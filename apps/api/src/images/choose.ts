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
import { paletteFor } from './palette.js';

export const CHOOSE_PROMPT_VERSION = 'choose-v2';

/** What the proposer is asked about. */
export interface ChoosableGarment {
  /** The aggregation key — the identity a choice is stored against. */
  key: string;
  item: string;
  /** The extraction's own parenthetical, moved out of the name. May be absent. */
  note?: string | null | undefined;
}

/**
 * NOTES THE EXTRACTION USES TO SAY "THIS IS NOT CLOTHING".
 *
 * ── WHY A WORD LIST AND NOT A CLASSIFIER ──
 *
 * A whole-costume plate recorded a cigarette as `gray twill` and a gun as
 * `black polyester` — the tool asserting a fabricated material fact about an
 * object that is not cloth. The renderer's good judgement hid it: it drew a
 * white cigarette and a black gun, so the picture looked right while the
 * record was wrong.
 *
 * Deciding what counts as wardrobe is a breakdown convention with
 * production-specific boundaries — a mask worn versus carried, a watch,
 * jewellery — and this codebase does not guess at those. So nothing here
 * classifies. It READS A LABEL THE EXTRACTION ALREADY WROTE: `cigarette
 * (prop)` became item `cigarette` with note `prop`, and the note is the whole
 * signal.
 *
 * ── IT UNDER-CATCHES ON PURPOSE ──
 *
 * The list is matched against the WHOLE note, not searched within it, and it
 * is deliberately short. An unlabelled prop still gets proposed for, which is
 * exactly where the product is today — so the change can only remove wrong
 * records, never add one.
 *
 * Measured on 1045 stored entries: 64 carry a note, 11 match this list. In the
 * scored plate, `cigarette` was labelled and `gun`, `radio`, `police badge`
 * and `holster` were not — so this catches one of that costume's four
 * non-garments. The other three are the extraction's silence, not this list's.
 */
const CATEGORY_NOTES = new Set([
  'prop', 'props', 'prop, not worn', 'not a garment', 'not clothing',
  'gun', 'weapon', 'makeup', 'jewellery', 'jewelry', 'food', 'drink',
]);

/**
 * True when the extraction labelled this entry as something other than
 * clothing. Such an entry is proposed nothing.
 */
export function isCategoryLabelled(note: string | null | undefined): boolean {
  if (note === null || note === undefined) return false;
  return CATEGORY_NOTES.has(note.trim().toLowerCase());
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

4. AN EMPTY FIELD IS NOT NEUTRALITY. This is the rule most easily misread.

   Leaving colour empty does not mean the garment has no colour. It means the
   image renderer picks one — silently, differently every time, and nobody can
   see that a choice was made. That is the exact situation this record exists
   to end. So for a garment that will be photographed, declining to name a
   colour is not restraint; it is handing the decision to a machine that
   cannot be asked about it.

   CHOOSE A COLOUR FOR EVERY GARMENT, and a material wherever the garment's
   name implies one.

5. LEAVE A FIELD EMPTY WHERE IT GENUINELY DOES NOT APPLY. Most garments have
   no pattern, no era and nothing notable about their condition or fit. Those
   fields SHOULD usually be empty — a plain shirt is not "1970s" and not
   "striped", and saying so would be an invention rather than a decision.

   The difference from rule 4 is whether the image forces the question.
   Colour and material are forced; pattern, era, condition and fit are not.

6. PLAIN AND ORDINARY. These are working garments in a real production, not
   costume design proposals. A shirt is more often white or blue than gold.

7. NEVER A PRICE, a brand, a person, or a place.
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
/**
 * WHY THE MODEL PROPOSED NOTHING — a required field, and an ENUM.
 *
 * ── WHY THIS EXISTS ──
 *
 * Nine trials in ten produced nothing, and an empty array is schema-valid and
 * carries no reason, so every explanation so far has been a guess. Requiring
 * the model to say WHY turns the largest unexplained behaviour in the feature
 * into something with evidence attached, for the cost of a few output tokens.
 *
 * ── AN ENUM, NOT FREE TEXT ──
 *
 * Free text would be a paragraph per call that nobody aggregates. These are
 * countable: "eleven of fifteen said `instruction_conflict`" is a finding, and
 * "the model wrote eleven different sentences about restraint" is not.
 *
 * `instruction_conflict` is in the list specifically to test whether the
 * prompt's own rules are teaching the model that nothing is the shape of a
 * correct answer. If that value dominates, the prompt is the cause.
 */
export const DECLINE_REASONS = [
  '',
  'nothing_suggested',
  'insufficient_information',
  'avoiding_invention',
  'permitted_words_unsuitable',
  'instruction_conflict',
] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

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
    // Strict mode requires every property, so the model must answer this on
    // every call — including the ones where it DID choose, which is what makes
    // the empty case comparable rather than special.
    required: ['garments', 'noneChosenBecause'],
    properties: {
      noneChosenBecause: {
        type: 'string',
        enum: [...DECLINE_REASONS],
        description:
          'If you left every field of every garment empty, say why. Use "" if '
          + 'you chose anything at all. "instruction_conflict" means the rules '
          + 'above seemed to ask you not to choose.',
      },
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

/** What happened to one garment's proposal. */
export interface GarmentChoiceOutcome {
  key: string;
  item: string;
  /** The words we kept. Empty when the model declined every field. */
  chosen: SpecifiedAttribute[];
  /**
   * Words the model asked for that the vocabulary does not hold, after the
   * repairs were spent. NOT dropped — carried out so the caller can record
   * them, because a silently dropped attribute is the inconsistency this
   * feature exists to remove with a feature on top that looks like it works.
   */
  rejected: string[];
  /** How many repairs this garment needed. 0 means the first answer was usable. */
  repairs: number;
  /**
   * True when the WHOLE call chose nothing for anything.
   *
   * Not the same as this garment having no attribute — that is ordinary. This
   * says the call as a whole produced nothing, which is the shape that hid a
   * completely wrong prompt behind a perfect-looking hit rate.
   */
  emptyBatch?: boolean;
  /** The extraction labelled this as not clothing, so it was never asked. */
  categoryLabelled?: boolean;
  /** On an empty batch: what the model said when asked why. */
  declineReason?: DeclineReason;
}

export interface ChoiceRun {
  outcomes: GarmentChoiceOutcome[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  providerError: string | null;
  /** Calls made, including repairs. The rate is what the cap is for. */
  calls: number;
  /** The whole call chose nothing. Counted, never retried — see below. */
  emptyBatch?: boolean;
  /**
   * What the model said when it chose nothing. `''` when it chose something.
   *
   * Required of it on every call, so the empty case is comparable to the
   * productive one rather than a special path with its own reporting.
   */
  declineReason?: DeclineReason;
}

/*
 * ── AN EMPTY BATCH IS NOT RETRIED, AND THE REASON MATTERS ──
 *
 * A repair is warranted when the answer was UNUSABLE: a word we do not hold is
 * a fact about the answer, and naming it changes the question. An empty answer
 * is schema-valid and may be the model's honest position, so re-asking the
 * same question unchanged is a retry, not a repair.
 *
 * The stronger reason is what a retry would have cost us. Run 1 returned empty
 * for all 101 garments because the PROMPT was wrong — it told the model an
 * empty field was the better answer. A retry loop would have rescued some
 * fraction of those and turned a 100%-wrong prompt into a flaky-looking 50%,
 * which is the reading nobody acts on.
 *
 * So it is recorded and counted. If the rate is high, the prompt is wrong and
 * the count is what says so — and a retry that sometimes rescues it destroys
 * the denominator that would have told us.
 */

/**
 * HOW MANY TIMES A REJECTED ANSWER IS RE-ASKED.
 *
 * Two, and the count is RECORDED rather than absorbed. A retry loop that hides
 * its own rate turns "the prompt is wrong" into "the feature is slow", and the
 * second reading is the one nobody acts on. If proposals routinely need two
 * repairs, the vocabulary is too small or the prompt is unclear, and the
 * measurement is what says which.
 */
export const MAX_REPAIRS = 2;

/** The words permitted, per kind, as a lookup. */
function permittedSets(
  vocabulary: Record<AttributeKind, string[]>,
): Map<AttributeKind, Set<string>> {
  return new Map(ATTRIBUTE_KINDS.map((k) => [k, new Set(vocabulary[k])] as const));
}

/**
 * Split one answer row into what we can keep and what we cannot.
 *
 * The rejected words are RETURNED, never discarded here. Whether they become a
 * repair or a recorded refusal is the caller's decision, and it cannot make it
 * without knowing what they were.
 */
function partition(
  row: Record<string, string> | undefined,
  permitted: Map<AttributeKind, Set<string>>,
): { chosen: SpecifiedAttribute[]; rejected: string[] } {
  const chosen: SpecifiedAttribute[] = [];
  const rejected: string[] = [];
  if (row === undefined) return { chosen, rejected };
  for (const kind of ATTRIBUTE_KINDS) {
    const word = (row[kind] ?? '').trim().toLowerCase();
    if (word === '') continue;
    if (permitted.get(kind)?.has(word) === true) chosen.push({ kind, word });
    else rejected.push(`${kind}:${word}`);
  }
  return { chosen, rejected };
}

/** Ask once. No repair decision, no storage. */
async function askOnce(
  input: {
    model: string; garments: readonly ChoosableGarment[];
    vocabulary: Record<AttributeKind, string[]>; note: string;
  },
): Promise<{
  rows: Record<string, string>[]; declineReason: DeclineReason;
  inputTokens: number; outputTokens: number;
  costUsd: number | null; providerError: string | null;
}> {
  const result = await completeJson({
    model: input.model,
    system: CHOOSE_SYSTEM_PROMPT,
    user: input.note === '' ? renderChoose(input.garments)
      : `${renderChoose(input.garments)}\n\n${input.note}`,
    schemaName: 'garment_choices',
    schema: chooseSchemaFor(input.vocabulary, input.garments.length),
    maxOutputTokens: Math.max(300, 60 * input.garments.length),
  });
  const answer = result.json as {
    garments?: Record<string, string>[]; noneChosenBecause?: string;
  } | null;
  return {
    rows: answer?.garments ?? [],
    declineReason: (answer?.noneChosenBecause ?? '') as DeclineReason,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    costUsd: result.costUsd,
    providerError: result.providerError ?? (answer === null ? 'the provider returned no answer' : null),
  };
}

/**
 * Propose choices for garments that have none, repairing at most twice.
 *
 * Returns what happened WITHOUT writing it. The caller decides whether to
 * store, because storing is what a user paid for and this function does not
 * know whether the request survived.
 */
export async function proposeChoices(
  tx: OrgTx,
  input: {
    orgId: string; model: string; garments: readonly ChoosableGarment[];
    /** When given, the palette's colours replace the vocabulary's for `colour`. */
    projectId?: string | undefined;
  },
): Promise<ChoiceRun> {
  const empty: ChoiceRun = {
    outcomes: [], inputTokens: 0, outputTokens: 0, costUsd: 0,
    providerError: null, calls: 0,
  };
  if (input.garments.length === 0) return empty;

  /*
   * A LABELLED NON-GARMENT IS NOT ASKED ABOUT AT ALL.
   *
   * Filtered before the call rather than dropped after it, so the entry costs
   * nothing and cannot come back with a material. It is returned in the
   * outcomes with an empty choice, so the caller still writes a row and the
   * garment does not silently look un-proposed.
   */
  const askable = input.garments.filter((g) => !isCategoryLabelled(g.note));
  const skipped = input.garments.filter((g) => isCategoryLabelled(g.note)).map((g) => ({
    key: g.key, item: g.item, chosen: [] as SpecifiedAttribute[],
    rejected: [] as string[], repairs: 0, categoryLabelled: true,
  }));
  if (askable.length === 0) {
    return { ...empty, outcomes: skipped };
  }

  /*
   * CHOOSABLE ONLY. The proposer picks words for a garment, which is CHOICE —
   * so `muted` and `bright` are not on offer, and neither is the duplicate
   * spelling of a colour already there. Detection's wider set is a different
   * question asked by a different caller.
   */
  const fullVocabulary = await vocabularyFor(tx, input.orgId, { choosableOnly: true });

  /*
   * ── THE PALETTE NARROWS THE COLOUR ENUM, AND NOTHING ELSE ──
   *
   * Six words instead of sixty-one. That is small enough for an invalid colour
   * to be a token the decoder cannot emit rather than something we validate and
   * repair — the repair path stops being the mechanism and becomes the fallback
   * for a provider that does not constrain decoding.
   *
   * THE REPAIR PATH STAYS ANYWAY. It is measured and tested, and the provider
   * is not ours. Deleting a guard because today's provider makes it unnecessary
   * is how a guard comes to be missing on the day the provider changes.
   *
   * NO PALETTE MEANS THE FULL VOCABULARY, not an empty enum. A project without
   * a palette proposes exactly as it did before this existed.
   */
  const palette = input.projectId === undefined
    ? null
    : await paletteFor(tx, { projectId: input.projectId });
  const vocabulary = palette === null || palette.colours.length === 0
    ? fullVocabulary
    : { ...fullVocabulary, colour: palette.colours.map((c) => c.word) };
  const permitted = permittedSets(vocabulary);

  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd: number | null = 0;
  let calls = 0;
  let declineReason: DeclineReason = '';

  /*
   * REPAIRS ARE ASKED FOR THE UNRESOLVED GARMENTS ONLY.
   *
   * Re-asking the whole set would re-open answers that were already usable and
   * pay for them again, and it would make `repairs` per garment meaningless —
   * a garment answered correctly first time would carry the repair count of
   * whichever one failed beside it.
   */
  const outcomes = new Map<string, GarmentChoiceOutcome>();
  let pending: ChoosableGarment[] = [...askable];
  let note = '';

  for (let round = 0; round <= MAX_REPAIRS && pending.length > 0; round += 1) {
    const answer = await askOnce({
      model: input.model, garments: pending, vocabulary, note,
    });
    calls += 1;
    declineReason = answer.declineReason;
    inputTokens += answer.inputTokens;
    outputTokens += answer.outputTokens;
    costUsd = costUsd === null || answer.costUsd === null ? null : costUsd + answer.costUsd;

    if (answer.providerError !== null) {
      /*
       * A PROVIDER FAILURE IS NOT A REJECTED PROPOSAL. It says nothing about
       * the vocabulary, so it must not be recorded as though the model had
       * asked for a word we do not hold. The caller stores nothing and the
       * garment stays unproposed — which is where it already was.
       */
      return {
        ...empty, inputTokens, outputTokens, costUsd, calls,
        outcomes: [...outcomes.values()],
        providerError: answer.providerError,
      };
    }

    const stillPending: ChoosableGarment[] = [];
    const rejectedThisRound: string[] = [];
    for (const [i, garment] of pending.entries()) {
      const { chosen, rejected } = partition(answer.rows[i], permitted);
      if (rejected.length === 0 || round === MAX_REPAIRS) {
        outcomes.set(garment.key, {
          key: garment.key, item: garment.item, chosen, rejected, repairs: round,
        });
        continue;
      }
      stillPending.push(garment);
      rejectedThisRound.push(...rejected);
    }
    pending = stillPending;

    if (pending.length > 0) {
      /*
       * THE REPAIR NAMES THE REJECTED WORDS. Re-asking the same question
       * unchanged is a retry, not a repair, and it would mostly get the same
       * answer — which is how a retry loop comes to look like a rate.
       */
      const unique = [...new Set(rejectedThisRound)];
      note =
        'Your previous answer used words that are not permitted: '
        + `${unique.join(', ')}. Those words do not exist in this production's `
        + 'vocabulary and cannot be used. Choose again from the permitted words '
        + 'only, or leave the field empty — an empty field is a better answer '
        + 'than an impermissible one.';
    }
  }

  const final = [...askable].map((g) => outcomes.get(g.key) ?? {
    key: g.key, item: g.item, chosen: [], rejected: [], repairs: 0,
  });

  /*
   * ── A WHOLE BATCH THAT CHOSE NOTHING IS ITS OWN OUTCOME ──
   *
   * A garment where the model declined one field is ordinary and correct —
   * most garments have no pattern and no era. A CALL where it declined every
   * field of every garment is a different fact, and it is the one that hid
   * Run 1: 101 garments, zero attributes, and every counter reading perfect
   * because a rate over nothing reads as success.
   *
   * Marked here rather than inferred by the caller, because the caller sees
   * one garment at a time and this is a property of the batch.
   */
  const emptyBatch = final.every((o) => o.chosen.length === 0 && o.rejected.length === 0);
  return {
    // The skipped entries are NOT part of the empty-batch judgement: they were
    // never asked, so counting them would make every all-prop call look like a
    // model that declined.
    outcomes: [
      ...final.map((o) => (emptyBatch ? { ...o, emptyBatch: true, declineReason } : o)),
      ...skipped,
    ],
    inputTokens, outputTokens, costUsd, calls, providerError: null,
    emptyBatch,
    declineReason,
  };
}
