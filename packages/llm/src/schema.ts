/**
 * ONE schema, every provider, and a deliberately narrow subset.
 *
 * DO NOT LOOSEN THIS. The restrictions below are not historical baggage from
 * one provider — they are the design, and the reason is structural:
 *
 *   STRUCTURED-OUTPUT SUPPORT VARIES BY PROVIDER AND BY MODEL, AND IT MOVES.
 *   Anthropic enforces a tool's `input_schema` and accepts close to full JSON
 *   Schema. OpenAI enforces `response_format: json_schema` with `strict: true`
 *   — but only for a schema meeting ITS OWN extra conditions, which are not
 *   the same conditions, and a schema that misses one is rejected outright
 *   rather than honoured loosely. Those conditions are expressed as a dialect
 *   below rather than by loosening the canonical schema.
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
 * THE LIST ABOVE DESCRIBES THE CANONICAL SCHEMA, NOT EVERY PAYLOAD WE SEND.
 * `additionalProperties` appears on that banned list and is nonetheless
 * REQUIRED by OpenAI's strict mode on every object. That is not a
 * contradiction and must not be resolved by loosening the canonical form: the
 * ban keeps one construct out of the shared subset, and
 * {@link openAiStrictJsonSchema} adds it back as a DIALECT, at the edge, for
 * the one provider that demands it. The banned-keyword test asserts against
 * `canonicalSchema()` for exactly this reason. Anything a single provider
 * requires belongs in a dialect; anything every provider must agree on belongs
 * in the canonical schema.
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
/**
 * How hard a garment is to obtain, as a TIER rather than a figure.
 *
 * Four tiers because that is what a rate card can price without pretending to
 * more precision than a reading of a screenplay supports. A model asked for a
 * number would produce one; asked which of four, it is making a judgement it
 * can actually defend.
 */
export const GARMENT_COMPLEXITY = ['simple', 'standard', 'complex', 'specialist'] as const;

/**
 * Rent it, make it, or either.
 *
 * `either` is a real answer and the honest default for most contemporary
 * clothing. Forcing a binary here would turn "an ordinary shirt" into a
 * fabrication decision the script does not support.
 */
export const GARMENT_SOURCING = ['rent', 'make', 'either'] as const;

export const garmentSchema = z.object({
  character: z
    .string()
    .describe('The character wearing it, exactly as the cue is printed in the script.'),
  item: z
    .string()
    .describe('The garment, as few words as possible: "wool overcoat", "state trooper uniform".'),
  complexity: z
    .enum(GARMENT_COMPLEXITY)
    .describe(
      'simple: everyday clothing, off the shelf. standard: needs fitting or ageing. '
        + 'complex: period, uniform, or built to a design. specialist: stunt, effects, '
        + 'or a hero piece needing duplicates.',
    ),
  sourcing: z
    .enum(GARMENT_SOURCING)
    .describe(
      'rent: exists to hire. make: must be built. either: ordinary enough that the '
        + 'production can decide. Say "either" when the script does not settle it.',
    ),
});

export type WireGarment = z.infer<typeof garmentSchema>;

export const extractionSchema = z.object({
  present_characters: z
    .array(z.string())
    .describe(
      /**
       * THE BASE RATE IS NOT IN HERE, DELIBERATELY.
       *
       * This used to end "Empty array when there are none, which is the common
       * case." That clause is the third of three places v3 told the model to
       * prefer nothing, and it is a PRIOR rather than a rule: it helps decide
       * no individual scene and lowers the threshold on all of them at once.
       * See systemPrompt() — v4 cuts all three together.
       *
       * "Empty array when there are none" stays, because that is a format
       * instruction and the model does need to know that [] is the right shape
       * rather than null or an apology.
       */
      'Characters PHYSICALLY PRESENT in the scene who are NOT already in the ' +
        'speaking roster supplied with it. The delta only. Never repeat a ' +
        'character that was given to you. Empty array when there are none.',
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
  /**
   * WHAT IS WORN, ITEM BY ITEM — AND NEVER WHAT IT COSTS.
   *
   * The model identifies garments and judges how hard each is to obtain. Code
   * multiplies those against the production's own rate card. That division is
   * the whole basis of the budget feature: every figure on a panel has to be
   * an arithmetic step somebody can point at, and a number the model invented
   * is a guess wearing a decimal point.
   *
   * `complexity` is a TIER, not a price. `sourcing` is a judgement about
   * availability, not a quote. Neither carries a currency and the content
   * validator rejects the whole extraction if one appears — see
   * `currency_leak` in content-validity.ts, which was written before this
   * field existed precisely so the first attempt fails loudly.
   */
  garments: z
    .array(garmentSchema)
    .describe(
      'Every distinct garment worn by a named character in this scene. Empty '
        + 'array when the scene describes no wardrobe. NEVER include a price, a '
        + 'currency, or any figure in money — that is computed elsewhere from '
        + "the production's own rates.",
    ),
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
  /**
   * The sentinel becomes a null tag AND a declined FLAG.
   *
   * Mapping it to null alone threw away the distinction the sentinel exists to
   * carry — a decline and a failure became the same value, one layer below
   * where the difference was created. See CostumeExtraction.mood_declined.
   */
  const declined = wire.mood_tag === MOOD_NONE;
  const tag = declined ? null : (wire.mood_tag as Exclude<typeof wire.mood_tag, typeof MOOD_NONE>);
  return {
    present_characters: wire.present_characters,
    background_count: wire.background_count,
    setting_type: wire.setting_type,
    weather: wire.weather.trim() === '' ? null : wire.weather,
    continuity_notes: wire.continuity_notes,
    costume_brief: wire.costume_brief,
    mood_tag: tag,
    mood_declined: declined,
    mood_label: wire.mood_label.trim() === '' ? null : wire.mood_label,
    mood_confidence: wire.mood_confidence,
    garments: wire.garments ?? [],
  };
}

// ---------------------------------------------------------------------------
// Payload generation — one schema in, two provider dialects out
// ---------------------------------------------------------------------------

export interface JsonSchemaNode {
  /** A string, or a null union like ["string", "null"] — see the strict dialect. */
  type: string | string[];
  description?: string;
  enum?: readonly string[];
  items?: JsonSchemaNode;
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  propertyOrdering?: string[];
  /** Emitted ONLY by the openai-strict dialect. Banned in the canonical form. */
  additionalProperties?: false;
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

/**
 * THE OPENAI-STRICT DIALECT.
 *
 * `strict: true` is enforced by the provider, and it enforces THREE conditions
 * that the canonical schema does not meet on its own:
 *
 *   1. `additionalProperties: false` on EVERY object.
 *   2. EVERY property listed in `required` — no optional properties at all.
 *   3. A field that may be absent is expressed as a NULL UNION
 *      (`type: ["string", "null"]`), never by omission from `required`.
 *
 * A schema missing any of them is REJECTED with a 400 rather than honoured
 * loosely, so this is a boundary condition, not a preference.
 *
 * WHY A DIALECT AND NOT A CHANGE TO THE CANONICAL SCHEMA. `additionalProperties`
 * is on the banned list at the top of this file, and that ban is right: it keeps
 * one more construct out of the subset every provider must agree on, and the
 * banned-keyword test asserts against `canonicalSchema()` for exactly that
 * reason. One provider's requirement belongs at the edge, applied on the way
 * out. Loosening the middle to satisfy an edge is how a shared subset stops
 * being shared.
 *
 * RULE 3 CURRENTLY HAS NOTHING TO BITE ON, and that is worth saying rather than
 * hiding. Every field in `extractionSchema` is required already — optionality is
 * expressed with SENTINELS (`""`, `"none"`) instead of nullability, for reasons
 * unrelated to OpenAI (see MOOD_NONE). So rules 1 and 2 do real work here and
 * rule 3 is a guard against a future edit. The test says so in as many words;
 * an assertion that cannot currently fail should announce itself rather than
 * pad a count.
 */
export function openAiStrictJsonSchema(batched = false): JsonSchemaNode {
  return applyStrict(stripOrdering(canonicalSchema(batched)));
}

/** Recursively apply strict mode's object conditions. */
function applyStrict(node: JsonSchemaNode): JsonSchemaNode {
  const out: JsonSchemaNode = { ...node };
  if (out.items) out.items = applyStrict(out.items);
  if (out.type === 'object' && out.properties) {
    const props: Record<string, JsonSchemaNode> = {};
    for (const [k, v] of Object.entries(out.properties)) props[k] = applyStrict(v);
    out.properties = props;
    out.additionalProperties = false;
    // Rule 2 restated at the point of emission rather than assumed from the
    // walker. `toNode` already sets required to every key; if that ever stops
    // being true this keeps the payload valid instead of shipping a 400.
    out.required = Object.keys(props);
  }
  return out;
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
