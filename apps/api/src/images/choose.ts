/**
 * PROPOSING WHAT THE SCRIPT DID NOT SAY.
 *
 * ── WHY IT IS PROPOSED IN TEXT AND NEVER READ OFF AN IMAGE ──
 *
 * The alternative is render first, describe what came back. That reverses the
 * direction of authority: the picture becomes the record and the record becomes
 * a caption on it. An image cannot decline to assert — it cannot say "the
 * script did not specify a colour", it can only show one — so a description
 * read off it is indistinguishable from a description of the script, and once
 * written down nothing marks which it was.
 *
 * The record governs the picture. The picture never governs the record.
 *
 * ── ONE CALL PER COSTUME, ONE DRAW ──
 *
 * Per costume because the garment list is the input either way, and one call
 * per garment would pay the instruction cost 1045 times.
 *
 * ONE DRAW, not the five the look extraction takes. Five draws exist there
 * because that extraction MEASURES something: support across draws is evidence
 * about what the script says. A chosen attribute is a DECISION, and five draws
 * of "what colour should this coat be" returns five colours with no sense in
 * which agreement among them means anything. Consensus is a tool for facts.
 *
 * ── THE INPUT IS THE GARMENT LIST, NOT THE SCENES ──
 *
 * Feeding the span text would let the model read attributes off the script,
 * which is `specified`'s job, done deterministically against a closed lexicon.
 * Blurring that boundary is the one thing this whole design exists to prevent.
 * It is also what makes this cheap: the look extraction's ~13,400 input tokens
 * per look are almost entirely span text and none of it is needed here.
 */
import { completeJson } from '@costume/llm';

import type { OrgTx } from '../org-context.js';
import { specifiedAttributes, ATTRIBUTE_KINDS, type AttributeKind, type SpecifiedAttribute } from './attributes.js';
import { vocabularyFor } from './vocabulary.js';

export const CHOOSE_PROMPT_VERSION = 'choose-v1';

/** What the proposer is asked about. */
export interface ChoosableGarment {
  /** The aggregation key — the identity a choice is stored against. */
  key: string;
  item: string;
}

export const CHOOSE_SYSTEM_PROMPT = `
You are helping a costume department record decisions it has to make anyway.

You are given garments from a screenplay breakdown. For each one, the script
may have specified some attributes and left others unstated. An image of the
garment has to show a colour whether or not the script named one, so somebody
decides. Today that somebody is an image renderer, silently and differently
each time. Your job is to make the decision explicit so a designer can see it
and change it.

RULES

1. CHOOSE ONLY FOR WHAT THE SCRIPT LEFT UNSTATED. If a garment already
   specifies a colour, do not choose a colour for it. You will be told what is
   already specified.

2. CHOOSE ONLY FROM THE PERMITTED WORDS. Each field lists the words you may
   use. A word outside that list is not an answer.

3. AT MOST ONE WORD PER FIELD. Two colours for one coat is two decisions in a
   field with room for one.

4. CHOOSE LESS RATHER THAN MORE. Leave a field empty when nothing about the
   garment suggests an answer. An empty field is a decision deferred to a
   person, which is a better outcome than a guess recorded as a decision.

5. PLAIN AND ORDINARY. These are working garments in a real production, not
   costume design proposals. A shirt is more often white or blue than gold.

6. NEVER A PRICE, a brand, a person, or a place.
`.trim();

/** Render the ask. Garment names and their specified attributes, nothing else. */
export function renderChoose(garments: readonly ChoosableGarment[]): string {
  const lines = garments.map((g, i) => {
    const already = specifiedAttributes(g.item);
    const stated = already.length === 0
      ? 'the script states nothing'
      : `the script states ${already.map((a) => `${a.kind} ${a.word}`).join(', ')}`;
    return `${i + 1}. ${g.item.trim()} — ${stated}`;
  });
  return `${lines.length} garments:\n\n${lines.join('\n')}`;
}

/**
 * The JSON schema, with each field's enum built FROM THE VOCABULARY TABLE.
 *
 * ── THIS IS WHAT MAKES THE VOCABULARY CONTROLLED ──
 *
 * A word the model invents is a SCHEMA VIOLATION, not a new row. If the schema
 * were open and the answer filtered afterwards, the model's vocabulary would
 * effectively be the vocabulary — and a term would enter the record the first
 * time a model happened to use it, which is a log of what the model said rather
 * than a controlled list.
 *
 * Built at call time rather than cached, because the whole point of the table
 * is that a designer can extend it and the next proposal should see the
 * extension.
 */
export function chooseSchemaFor(
  vocabulary: Record<AttributeKind, string[]>,
  garmentCount: number,
): Record<string, unknown> {
  const fields = Object.fromEntries(ATTRIBUTE_KINDS.map((kind) => [kind, {
    // `''` is how the model declines a field. A nullable field in strict mode
    // is a different shape per provider; an empty-string member of the enum is
    // the same everywhere and unambiguous.
    type: 'string',
    enum: ['', ...vocabulary[kind]],
    description: `The ${kind} we choose, or "" to leave it to a person.`,
  }]));
  return {
    type: 'object',
    additionalProperties: false,
    required: ['garments'],
    properties: {
      garments: {
        type: 'array',
        minItems: garmentCount,
        maxItems: garmentCount,
        description:
          `One entry per garment, in the order given. Exactly ${garmentCount}.`,
        items: {
          type: 'object',
          additionalProperties: false,
          // Strict mode requires every property, so the model must state a
          // value for each field even when that value is "".
          required: [...ATTRIBUTE_KINDS],
          properties: fields,
        },
      },
    },
  };
}

export interface ChoiceRun {
  /** Per garment key, in the order asked. */
  choices: { key: string; chosen: SpecifiedAttribute[] }[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  providerError: string | null;
}

/**
 * Propose choices for garments that have none.
 *
 * Returns what the model chose WITHOUT writing it. The caller decides whether
 * to store it, because storing is what a user paid for and this function does
 * not know whether the request survived.
 */
export async function proposeChoices(
  tx: OrgTx,
  input: { orgId: string; model: string; garments: readonly ChoosableGarment[] },
): Promise<ChoiceRun> {
  const empty: ChoiceRun = {
    choices: [], inputTokens: 0, outputTokens: 0, costUsd: 0, providerError: null,
  };
  if (input.garments.length === 0) return empty;

  const vocabulary = await vocabularyFor(tx, input.orgId);
  const result = await completeJson({
    model: input.model,
    system: CHOOSE_SYSTEM_PROMPT,
    user: renderChoose(input.garments),
    schemaName: 'garment_choices',
    schema: chooseSchemaFor(vocabulary, input.garments.length),
    // ~35 tokens a garment for six short fields, plus JSON overhead.
    maxOutputTokens: Math.max(300, 60 * input.garments.length),
  });

  const shared = {
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    costUsd: result.costUsd,
  };
  const answer = result.json as { garments?: Record<string, string>[] } | null;
  if (result.providerError !== undefined || answer === null) {
    return {
      ...empty, ...shared,
      providerError: result.providerError ?? 'the provider returned no answer',
    };
  }

  /*
   * THE ANSWER IS RE-CHECKED AGAINST THE VOCABULARY, even though the schema
   * already constrained it.
   *
   * Not defensiveness — the enum is enforced by the PROVIDER, and this codebase
   * has a standing rule about guards whose only caller is somebody else's
   * promise. A word that arrives outside the vocabulary is dropped rather than
   * stored, because storing it would be the one thing the table exists to make
   * impossible: a term entering as a side effect of a model using it.
   */
  const permitted = new Map(
    ATTRIBUTE_KINDS.map((k) => [k, new Set(vocabulary[k])] as const),
  );
  const rows = answer.garments ?? [];
  const choices: ChoiceRun['choices'] = [];
  for (const [i, garment] of input.garments.entries()) {
    const row = rows[i];
    if (row === undefined) continue;
    const chosen: SpecifiedAttribute[] = [];
    for (const kind of ATTRIBUTE_KINDS) {
      const word = (row[kind] ?? '').trim().toLowerCase();
      if (word === '') continue;
      if (permitted.get(kind)?.has(word) !== true) continue;
      chosen.push({ kind, word });
    }
    choices.push({ key: garment.key, chosen });
  }
  return { ...shared, choices, providerError: null };
}
