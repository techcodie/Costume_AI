/**
 * IS THIS ANSWER THE SHAPE WE ASKED FOR? A ZERO-DEPENDENCY CHECK.
 *
 * Anthropic's structured output and OpenAI's strict mode ENFORCE a schema at
 * the provider. An OpenAI-compatible service may not: it can take
 * `strict: false`, or refuse `json_schema` outright so that we fall back to
 * `json_object`, which promises JSON and nothing about its shape. So on that
 * path the schema is enforced HERE, after the answer arrives, and an answer
 * that misses it is a provider failure — never accepted silently.
 *
 * ── THE SUBSET, AND WHY IT IS ENOUGH ──
 *
 * Every schema this repo sends is built from the same few constructs (see
 * schema.ts, capabilities.ts, video-analysis.ts, choose.ts): `type` (one name
 * or a null union such as ["string", "null"]), `properties`, `required`,
 * `additionalProperties: false`, `items`, `enum`, `minItems`, `maxItems`. Those
 * are checked, plus the numeric and length bounds and `anyOf`, which are cheap.
 *
 * A KEYWORD THIS FILE DOES NOT KNOW IS A THROW, not a pass. A checker that
 * skipped `oneOf` would report every answer to a `oneOf` schema as valid —
 * a guard that silently does not apply, which is worse than none. Annotations
 * that constrain nothing (`description`, `title`, `propertyOrdering`) are
 * listed and ignored.
 */

const ANNOTATIONS = new Set(['description', 'title', 'propertyOrdering', 'default', 'examples', '$schema']);
const CHECKED = new Set([
  'type', 'properties', 'required', 'additionalProperties', 'items', 'enum',
  'minItems', 'maxItems', 'minimum', 'maximum', 'minLength', 'maxLength', 'anyOf',
]);

/** Thrown when a schema uses a keyword this checker cannot enforce. A caller bug, not a model's. */
export class UncheckableSchema extends Error {
  constructor(keyword: string, path: string) {
    super(`json-schema-check: "${keyword}" at ${path} is not a keyword this checker enforces. Add it here, or keep it out of the schema.`);
    this.name = 'UncheckableSchema';
  }
}

const typeOf = (v: unknown): string => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
};

const matchesType = (v: unknown, t: string): boolean => {
  const actual = typeOf(v);
  if (t === 'number') return actual === 'number' || actual === 'integer';
  return actual === t;
};

const show = (v: unknown): string => {
  const s = JSON.stringify(v);
  return s === undefined ? String(v) : s.length > 40 ? `${s.slice(0, 40)}…` : s;
};

/**
 * Every way `value` misses `schema`, as readable lines. Empty means it fits.
 *
 * Stops descending into a node once its type is wrong — "expected object, got
 * string" is the finding, and twenty missing properties under it are noise.
 */
export function checkJsonSchema(value: unknown, schema: Record<string, unknown>, path = '$'): string[] {
  for (const k of Object.keys(schema)) {
    if (!CHECKED.has(k) && !ANNOTATIONS.has(k)) throw new UncheckableSchema(k, path);
  }
  const problems: string[] = [];

  const anyOf = schema['anyOf'];
  if (Array.isArray(anyOf)) {
    const fits = anyOf.some((branch) => checkJsonSchema(value, branch as Record<string, unknown>, path).length === 0);
    if (!fits) problems.push(`${path}: matches none of its ${anyOf.length} alternatives`);
  }

  const type = schema['type'];
  if (type !== undefined) {
    const allowed = Array.isArray(type) ? type.map(String) : [String(type)];
    if (!allowed.some((t) => matchesType(value, t))) {
      problems.push(`${path}: expected ${allowed.join(' or ')}, got ${typeOf(value)}`);
      return problems;
    }
  }

  const choices = schema['enum'];
  if (Array.isArray(choices) && !choices.some((c) => c === value)) {
    problems.push(`${path}: ${show(value)} is not one of ${choices.map(show).join(', ')}`);
  }

  if (typeof value === 'string') {
    const min = schema['minLength'];
    const max = schema['maxLength'];
    if (typeof min === 'number' && value.length < min) problems.push(`${path}: shorter than ${min} characters`);
    if (typeof max === 'number' && value.length > max) problems.push(`${path}: longer than ${max} characters`);
  }

  if (typeof value === 'number') {
    const min = schema['minimum'];
    const max = schema['maximum'];
    if (typeof min === 'number' && value < min) problems.push(`${path}: ${value} is below ${min}`);
    if (typeof max === 'number' && value > max) problems.push(`${path}: ${value} is above ${max}`);
  }

  if (Array.isArray(value)) {
    const min = schema['minItems'];
    const max = schema['maxItems'];
    if (typeof min === 'number' && value.length < min) problems.push(`${path}: ${value.length} items, at least ${min} required`);
    if (typeof max === 'number' && value.length > max) problems.push(`${path}: ${value.length} items, at most ${max} allowed`);
    const items = schema['items'];
    if (items !== null && typeof items === 'object' && !Array.isArray(items)) {
      value.forEach((v, i) => problems.push(...checkJsonSchema(v, items as Record<string, unknown>, `${path}[${i}]`)));
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    const properties = (schema['properties'] ?? {}) as Record<string, Record<string, unknown>>;
    const required = Array.isArray(schema['required']) ? (schema['required'] as unknown[]).map(String) : [];
    for (const key of required) {
      if (!(key in o)) problems.push(`${path}: missing required property "${key}"`);
    }
    const extra = schema['additionalProperties'];
    for (const [key, v] of Object.entries(o)) {
      const own = properties[key];
      if (own !== undefined) {
        problems.push(...checkJsonSchema(v, own, `${path}.${key}`));
      } else if (extra === false) {
        problems.push(`${path}: unexpected property "${key}"`);
      } else if (extra !== null && typeof extra === 'object') {
        problems.push(...checkJsonSchema(v, extra as Record<string, unknown>, `${path}.${key}`));
      }
    }
  }

  return problems;
}
