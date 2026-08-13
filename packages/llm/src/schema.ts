/**
 * ONE schema, every provider, and a deliberately narrow subset.
 *
 * DO NOT LOOSEN THIS. The restrictions below are not historical baggage from
 * one provider — they are the design, and the reason is structural:
 *
 *   STRUCTURED-OUTPUT SUPPORT VARIES BY PROVIDER AND BY MODEL, AND IT MOVES.
 *   Anthropic enforces a tool's `input_schema` and accepts close to full JSON
 *   Schema. OpenRouter is a router fronting hundreds of models, and whether
 *   `response_format: json_schema` is ENFORCED, honoured loosely, or quietly
 *   ignored depends on which upstream serves the request — a decision we do
 *   not make and are not told about.
 *
 * The failure mode being designed out is a schema that VALIDATES on one
 * provider and SILENTLY DEGRADES on another: a field dropped, a union
 * collapsed, a constraint ignored. That produces plausible output which is
 * subtly wrong and raises no error anywhere. Restricting the schema to
 * constructs every provider treats identically is what makes a result on one
 * provider mean anything about another.
 *
 * So this schema uses only what is boring everywhere:
 *
 *   USED:     object, string, integer, number, boolean, array of string,
 *             enum on string, properties, required, description, and exactly
 *             ONE level of nesting (a batch is an array of objects)
 *   NOT USED: $ref / $defs, oneOf / anyOf / allOf, additionalProperties,
 *             patternProperties, propertyNames, pattern, minLength,
 *             maxLength, uniqueItems, multipleOf, prefixItems, optional fields
 *
 * The Zod walker below THROWS on anything outside that list, so widening the
 * schema by accident is a build failure rather than a production surprise. A
 * test greps the generated payload for all fourteen banned keywords.
 *
 * HISTORICAL NOTE, kept because the constraint outlived its origin: the list
 * was originally drawn to the intersection with Gemini's OpenAPI-subset
 * `responseSchema`, which could not express type unions at all. Gemini has
 * since been removed from this codebase. The subset stayed, because the
 * argument above never depended on it.
 *
 * EVERY FIELD IS REQUIRED. Optionality is another thing providers treat
 * differently. A model with nothing to say fills in the empty value rather
 * than omitting the key — see the sentinel note on {@link extractionSchema}.
 */

import { z } from 'zod';

import { MOOD_TAGS, type CostumeExtraction } from './eval-types.js';

/**
 * The sentinel for "this scene has no mood".
 *
 * AN EXPLICIT VALUE THE MODEL CAN RETURN, and that is the whole point. It makes
 * "the model declined to assign a mood" distinguishable from "the field is
 * missing" — one is an answer and the other is a malformed response, and the
 * hallucination check depends on telling them apart. A scene labelled
 * `mood_applicable: false` scores a hallucination when a real tag comes back
 * and scores nothing when `"none"` does; a null or an absent field would
 * collapse "declined" into "broken" and the check with it.
 *
 * `weather: ""` is the same shape applied to a weaker case — marginal on its
 * own, kept for consistency so there is one convention rather than two.
 *
 * (These began as a workaround for a provider that could not express nullable
 * types. That provider is gone; the sentinels earn their place independently
 * and reverting them to nullable types would be churn that weakens the
 * hallucination check.)
 */
export const MOOD_NONE = 'none';

/** Mood values as they appear ON THE WIRE — the seven, plus the sentinel. */
export const WIRE_MOOD_VALUES = [...MOOD_TAGS, MOOD_NONE] as const;

/**
 * The single source of truth. Both provider payloads are generated from it and
 * every response is parsed through it.
 */
export const extractionSchema = z.object({
  present_characters: z
    .array(z.string())
    .describe(
      'Characters PHYSICALLY PRESENT in the scene who are NOT already in the ' +
        'speaking roster supplied with it. The delta only. Never repeat a ' +
        'character that was given to you. Empty array when there are none, ' +
        'which is the common case.',
    ),
  background_count: z
    .number()
    .int()
    .describe(
      'How many non-speaking background people the scene needs. 0 when none. ' +
        'Use the number the script states when it states one.',
    ),
  setting_type: z
    .string()
    .describe('Short setting descriptor, e.g. "Indoor War Room", "Outdoor Market Lane".'),
  weather: z
    .string()
    .describe('Weather affecting costume, or "" when the scene states none.'),
  continuity_notes: z
    .array(z.string())
    .describe('Costume continuity a designer would need. Empty array when there is none.'),
  costume_brief: z
    .string()
    .describe('Two or three sentences a costume director could work from.'),
  mood_tag: z
    .enum(WIRE_MOOD_VALUES)
    .describe(
      'The scene mood, from the closed list. Return "none" when the scene has ' +
        'no content to have a mood about — an OMITTED slot or an empty scene. ' +
        '"none" is a real answer and the correct one there; guessing a mood for ' +
        'an empty scene is a failure, not a neutral result.',
    ),
  mood_label: z
    .string()
    .describe('Display string for the mood, e.g. "Tense / Strategic". "" when mood_tag is "none".'),
  mood_confidence: z
    .number()
    .describe('How confident you are in mood_tag, 0 to 1.'),
});

export type WireExtraction = z.infer<typeof extractionSchema>;

/**
 * One scene inside a batch, tagged with the ref it must echo back.
 *
 * THE REF IS AN INTEGRITY CHECK, not a convenience. A batched call can silently
 * drop a scene, merge two, or return seven results for eight inputs, and
 * position alone cannot tell you which — the array still looks plausible. With
 * a ref the runner asserts every one comes back exactly once, and a batch that
 * fails that is a PROVIDER FAILURE counted with the 429s rather than a quality
 * signal blamed on the model.
 */
export const batchItemSchema = extractionSchema.extend({
  scene_ref: z
    .string()
    .describe('Echo back the scene_ref you were given for this scene, exactly.'),
});

export const batchSchema = z.object({
  scenes: z.array(batchItemSchema).describe('One entry per scene given, in any order.'),
});

export type WireBatchItem = z.infer<typeof batchItemSchema>;

/** Parse a batched response. Errors are data, as with the single-scene path. */
export function parseBatch(
  value: unknown,
): { ok: true; items: WireBatchItem[] } | { ok: false; errors: string[] } {
  const parsed = batchSchema.safeParse(value);
  if (parsed.success) return { ok: true, items: parsed.data.scenes };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

/** Sentinels back to nulls, so nothing above this layer knows they existed. */
export function normaliseExtraction(wire: WireExtraction): CostumeExtraction {
  const tag = wire.mood_tag === MOOD_NONE ? null : wire.mood_tag;
  return {
    present_characters: wire.present_characters,
    background_count: wire.background_count,
    setting_type: wire.setting_type,
    weather: wire.weather.trim() === '' ? null : wire.weather,
    continuity_notes: wire.continuity_notes,
    costume_brief: wire.costume_brief,
    mood_tag: tag,
    mood_label: wire.mood_label.trim() === '' ? null : wire.mood_label,
    mood_confidence: wire.mood_confidence,
  };
}

// ---------------------------------------------------------------------------
// Payload generation — one schema in, two provider dialects out
// ---------------------------------------------------------------------------

interface JsonSchemaNode {
  type: string;
  description?: string;
  enum?: readonly string[];
  items?: JsonSchemaNode;
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  propertyOrdering?: string[];
}

/**
 * Walk the Zod object and emit a plain schema node.
 *
 * Hand-written rather than `zod-to-json-schema`, for one reason: a general
 * converter emits everything Zod can express, including the unions,
 * `additionalProperties` and `$ref`s this schema exists to avoid. It would
 * happily produce output that one provider rejects and the other quietly
 * mangles. This walker handles the five constructs the intersection allows and
 * THROWS on anything else, which turns "we accidentally used a union" into a
 * build-time failure instead of a silent one in production.
 */
function toNode(schema: z.ZodTypeAny): JsonSchemaNode {
  const def = schema.def as { type: string; [k: string]: unknown };
  const description = schema.description;
  const withDescription = (node: JsonSchemaNode): JsonSchemaNode =>
    description === undefined ? node : { ...node, description };

  switch (def.type) {
    case 'string':
      return withDescription({ type: 'string' });
    case 'number': {
      // zod 4 records `.int()` as a CHECK carrying format 'safeint', not as a
      // field on the def. Getting this wrong emits `number` where `integer`
      // was meant, and both providers will then happily return 3.5 people.
      const checks = (def['checks'] ?? []) as { def?: { format?: string } }[];
      const isInt = checks.some((c) => c.def?.format === 'safeint' || c.def?.format === 'int32');
      return withDescription({ type: isInt ? 'integer' : 'number' });
    }
    case 'boolean':
      return withDescription({ type: 'boolean' });
    case 'enum': {
      const values = Object.values((def['entries'] ?? {}) as Record<string, string>);
      return withDescription({ type: 'string', enum: values });
    }
    case 'array':
      return withDescription({
        type: 'array',
        items: toNode(def['element'] as z.ZodTypeAny),
      });
    case 'object': {
      const shape = (def['shape'] ?? {}) as Record<string, z.ZodTypeAny>;
      const properties: Record<string, JsonSchemaNode> = {};
      const keys = Object.keys(shape);
      for (const key of keys) properties[key] = toNode(shape[key] as z.ZodTypeAny);
      return withDescription({
        type: 'object',
        properties,
        required: keys,
        // Some providers honour field order and others ignore the key.
        // Emitting it costs nothing and keeps output order stable across
        // providers, which matters when diffing one against another.
        propertyOrdering: keys,
      });
    }
    default:
      throw new Error(
        `schema.ts: "${def.type}" is outside the provider intersection. ` +
          'Unions, optionals, records and refs are excluded deliberately — see the ' +
          'note at the top of this file before widening this.',
      );
  }
}

/**
 * The canonical schema node, before any provider dialect is applied.
 *
 * `propertyOrdering` is emitted here and stripped for providers that do not
 * know it — see {@link stripOrdering}. It costs nothing and makes two
 * providers emit fields in the same order, which matters when diffing one
 * against another.
 */
export function canonicalSchema(batched = false): JsonSchemaNode {
  return toNode(batched ? batchSchema : extractionSchema);
}

/** JSON Schema for an OpenAI-compatible `response_format.json_schema`. */
export function openAiJsonSchema(batched = false): JsonSchemaNode {
  return anthropicInputSchema(batched);
}


/** `input_schema` for an Anthropic forced-tool call. */
export function anthropicInputSchema(batched = false): JsonSchemaNode {
  const node = stripOrdering(canonicalSchema(batched));
  return node;
}

/** propertyOrdering is a vendor extension; strip it, at every level. */
function stripOrdering(node: JsonSchemaNode): JsonSchemaNode {
  const { propertyOrdering: _drop, ...rest } = node;
  const out: JsonSchemaNode = { ...rest };
  if (out.items) out.items = stripOrdering(out.items);
  if (out.properties) {
    const props: Record<string, JsonSchemaNode> = {};
    for (const [k, v] of Object.entries(out.properties)) props[k] = stripOrdering(v);
    out.properties = props;
  }
  return out;
}

/**
 * Parse a provider response into a normalised extraction.
 *
 * Returns the errors rather than throwing: a malformed response is DATA about
 * the provider, and the eval's schema-validity rate is exactly the count of
 * these. Throwing would turn a measurement into an outage.
 */
export function parseExtraction(
  value: unknown,
): { ok: true; value: CostumeExtraction } | { ok: false; errors: string[] } {
  const parsed = extractionSchema.safeParse(value);
  if (parsed.success) return { ok: true, value: normaliseExtraction(parsed.data) };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}
