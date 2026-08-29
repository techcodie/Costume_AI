/**
 * THE PROMPT AND THE SCHEMA THE PROVIDER ENFORCES MUST AGREE.
 *
 * ── THE FAILURE THIS EXISTS FOR, WHICH COST $0.0574 ──
 *
 * Two look schemas existed: a Zod one, exported and used by nothing, and a
 * hand-written JSON one inside `apps/api/src/budget/looks.ts` that the provider
 * actually enforced.
 *
 * `worn` and `alternatives` were added to the dead copy and the prompt was
 * updated to ask for them. The enforced copy still said
 * `required: ['item','complexity','sourcing']` with `additionalProperties:
 * false`, so **the model was structurally forbidden from obeying an instruction
 * it had been given.** A full run came back with none of the new fields, and
 * NOTHING RAISED — the output was valid, well-formed, and the wrong shape.
 *
 * When a prompt and a schema disagree, the schema wins SILENTLY. That is the
 * whole hazard: the loser is the half a human wrote and reads.
 *
 * One copy fixed that instance. This is what stops the next one.
 *
 * ── IT CHECKS BOTH DIRECTIONS, AND THE SECOND IS THE ONE NOBODY EXPECTS ──
 *
 *   prompt -> schema   a field the prompt asks for that the schema forbids.
 *                      The $0.0574 case. Output silently missing it.
 *
 *   schema -> prompt   a field the schema REQUIRES that the prompt never
 *                      explains. Strict mode has no "absent", so the model must
 *                      emit something for it — and an undescribed required
 *                      field is an invitation to invent. Measured in the same
 *                      week: `worn` came back populated on 82% of garments with
 *                      anatomy rather than script content, because the schema
 *                      demanded a string and the prompt had not yet said what
 *                      did not count.
 *
 * ── AND WHY IT IS TEXT MATCHING, SAID OUT LOUD ──
 *
 * There is no way to ask a prompt what fields it means. This looks for the
 * field NAME appearing in the prompt text, which is a proxy: a prompt could
 * name a field and describe it wrongly and still pass. It catches the
 * structural disagreement, which is the one that is invisible; it does not
 * check that the description is any good. Stated because a guard read as
 * covering more than it does is how several of these got through.
 */
import { describe, expect, it } from 'vitest';

import { LOOK_JSON_SCHEMA, LOOK_SYSTEM_PROMPT } from '../src/look.js';
import { openAiStrictJsonSchema } from '../src/schema.js';
import { SYSTEM_PROMPT } from '../src/prompt.js';

interface Node {
  type?: string;
  properties?: Record<string, Node>;
  items?: Node;
  required?: string[];
  /** Sent to the model alongside the shape — checked as an explanation. */
  description?: string;
  /** Enum values are legitimate backticked tokens in a prompt; not fields. */
  enum?: string[];
}

/**
 * Every property name the schema requires, at any depth.
 *
 * Nested rather than top-level: the fields that go wrong are inside `items`
 * and inside `scenes`, which is exactly where a top-level check would miss
 * them.
 */
function requiredFields(
  node: Node, out = new Map<string, Node>(),
): Map<string, Node> {
  if (node.properties !== undefined) {
    for (const [name, child] of Object.entries(node.properties)) {
      // Only names the schema REQUIRES. An optional property nothing mentions
      // is not a trap, because the model may simply omit it.
      if (node.required?.includes(name) === true) out.set(name, child);
      requiredFields(child, out);
    }
  }
  if (node.items !== undefined) requiredFields(node.items, out);
  return out;
}

/**
 * Field-shaped tokens the prompt refers to.
 *
 * Two spellings, because the two prompts use two conventions: backticked
 * (`item`) in the look prompt, and bare snake_case (`mood_tag`) in the analysis
 * prompt. Both are matched rather than one being imposed, because rewriting a
 * prompt to satisfy a test changes what the model reads.
 */
function mentioned(prompt: string): Set<string> {
  const out = new Set<string>();
  for (const m of prompt.matchAll(/`([a-zA-Z_][a-zA-Z0-9_]*)`/g)) out.add(m[1] ?? '');
  for (const m of prompt.matchAll(/\b([a-z][a-z0-9]*_[a-z0-9_]+)\b/g)) out.add(m[1] ?? '');
  // Bare single words are matched by presence, not by pattern — see below.
  return out;
}

/** Every value of every enum in the schema, at any depth. */
function enumsIn(node: Node, out = new Set<string>()): Set<string> {
  for (const value of node.enum ?? []) out.add(value);
  for (const child of Object.values(node.properties ?? {})) enumsIn(child, out);
  if (node.items !== undefined) enumsIn(node.items, out);
  return out;
}

/** Does the prompt refer to this field at all? */
function refersTo(prompt: string, field: string): boolean {
  if (mentioned(prompt).has(field)) return true;
  // A single-word field like `item` or `notes` will not look distinctive, so
  // fall back to a word-boundary search of the prompt text. Loose on purpose:
  // a false PASS here is a prompt that mentions the word somewhere, which is
  // weak; a false FAIL would be a test nobody can satisfy.
  return new RegExp(`\\b${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(prompt);
}

const SUBJECTS: { name: string; schema: Node; prompt: string }[] = [
  { name: 'look', schema: LOOK_JSON_SCHEMA as Node, prompt: LOOK_SYSTEM_PROMPT },
  // The analysis schema is DERIVED from Zod rather than hand-written, so it has
  // never had the duplication. Checked anyway: derivation is what stops the
  // drift TODAY, and a future hand-written override would not announce itself.
  { name: 'analysis', schema: openAiStrictJsonSchema() as Node, prompt: SYSTEM_PROMPT },
];

describe('the prompt and the enforced schema agree', () => {
  for (const subject of SUBJECTS) {
    it(`${subject.name}: every required field is explained in the prompt`, () => {
      const fields = [...requiredFields(subject.schema)];
      // The check is only meaningful if there ARE fields — an empty set would
      // pass silently, which is the shape of every guard that stopped working.
      expect(fields.length, 'no required fields found — this check ran on nothing')
        .toBeGreaterThan(2);

      /*
       * EXPLAINED IN EITHER PLACE. The schema's `description` strings are sent
       * to the model along with the shape — verified: every field of the
       * analysis schema carries one — so a field documented there is not
       * undescribed just because the prose prompt does not repeat it.
       *
       * The first version of this test demanded the PROMPT mention it and
       * flagged four fields that the schema explains perfectly well. That would
       * have been a style rule about where documentation lives, enforced as
       * though it were a correctness guard.
       */
      const unexplained = fields
        .filter(([name, node]) => !refersTo(subject.prompt, name)
          && (node.description ?? '').trim() === '')
        .map(([name]) => name);
      expect(
        unexplained,
        'REQUIRED by the schema and explained NOWHERE the model reads — not in the '
        + 'prompt, and no `description` on the schema node. Strict mode has no '
        + '"absent", so the model must emit a value for these, and an undescribed '
        + 'required field is an invitation to invent one. Describe it in one place '
        + 'or the other.',
      ).toEqual([]);
    });
  }

  /**
   * THE $0.0574 CASE, in the direction it actually happened.
   *
   * The look prompt names its fields in backticks specifically so this is
   * checkable. A backticked token that is not a field in the enforced schema is
   * either a field the schema forbids — the bug — or prose that happens to be
   * backticked, which is why the message says to check both.
   */
  it('look: every field the prompt names in backticks exists in the schema', () => {
    const fields = requiredFields(LOOK_JSON_SCHEMA as Node);
    const backticked = [...LOOK_SYSTEM_PROMPT.matchAll(/`([a-zA-Z_][a-zA-Z0-9_]*)`/g)]
      .map((m) => m[1] ?? '');
    expect(backticked.length, 'the look prompt names no fields — has it been rewritten?')
      .toBeGreaterThan(0);

    /*
     * ENUM VALUES ARE NOT FIELDS, and the prompt legitimately backticks them.
     *
     * The look prompt names `unspecified` and `mid` when explaining the layer
     * vocabulary — that is exactly the description the OTHER direction of this
     * test wants, and flagging it would push documentation out of the prompt to
     * satisfy a check. Collected from the schema rather than listed here, so a
     * new enum value needs no edit.
     */
    const enumValues = enumsIn(LOOK_JSON_SCHEMA as Node);
    const missing = [...new Set(backticked)]
      .filter((f) => !fields.has(f) && !enumValues.has(f));
    expect(
      missing,
      'named in the prompt and NOT a required field of the schema the provider '
      + 'enforces. The schema wins silently, so the model cannot return these. '
      + 'Add them to the schema, or stop asking for them.',
    ).toEqual([]);
  });

  /**
   * ONE SCHEMA, NOT TWO. The guard above compares a prompt to a schema; this
   * asserts there is only one schema to compare it to.
   */
  it('the look schema is defined once, beside its prompt', async () => {
    const looksSource = await import('node:fs/promises')
      .then((fs) => fs.readFile(
        new URL('../../../apps/api/src/budget/looks.ts', import.meta.url), 'utf8',
      ));
    // A second hand-written JSON schema in the consumer is exactly what went
    // wrong. It must IMPORT the one in look.ts, not declare its own.
    expect(
      /const\s+LOOK_JSON_SCHEMA\s*[:=]/.test(looksSource),
      'looks.ts declares its own LOOK_JSON_SCHEMA again — that is the duplication '
      + 'that cost $0.0574. Import it from @costume/llm.',
    ).toBe(false);
    expect(looksSource).toContain('LOOK_JSON_SCHEMA');
  });
});
