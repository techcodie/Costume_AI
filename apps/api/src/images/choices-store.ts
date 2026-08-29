/**
 * READING AND WRITING `garment_choices`.
 *
 * ── AN EDITED CHOICE OUTRANKS A PROPOSED ONE, ALWAYS ──
 *
 * `storeProposed` will not overwrite a `user_edited` row. The failure that
 * prevents is a background re-proposal quietly discarding a designer's
 * decision — which would be indistinguishable, afterwards, from the model
 * having agreed with them. Replacing an edited choice requires the caller to
 * say so, through `storeEdited`.
 *
 * ── AND `chosen` NULL IS NOT `chosen` EMPTY ──
 *
 * NULL means nobody has proposed anything. `[]` means a designer looked and
 * removed everything. Both produce no attribute block, and they are different
 * facts about who has been here — the same distinction `mood_declined` draws
 * against "not analysed".
 */
import type { OrgTx } from '../org-context.js';
import type { SpecifiedAttribute } from './attributes.js';

export interface GarmentChoice {
  aggregationKey: string;
  /** NULL in the database becomes `null` here: not yet proposed. */
  chosen: SpecifiedAttribute[] | null;
  chosenSource: 'proposed' | 'user_edited' | null;
  state: 'chosen' | 'not_applicable' | 'proposal_rejected' | 'proposal_empty';
  reason: string | null;
  /** Repairs this garment needed. Null when nothing was proposed for it. */
  repairs: number | null;
}

/** Every choice recorded for one costume, by aggregation key. */
export async function choicesFor(
  tx: OrgTx, input: { scriptId: string; costumeKey: string },
): Promise<Map<string, GarmentChoice>> {
  const rows = await tx<{
    aggregation_key: string; chosen: SpecifiedAttribute[] | null;
    chosen_source: string | null; state: string; reason: string | null;
    repairs: number | null;
  }[]>`
    select aggregation_key, chosen, chosen_source, state, reason, repairs
    from garment_choices
    where script_id = ${input.scriptId}::uuid and costume_key = ${input.costumeKey}`;
  return new Map(rows.map((r) => [r.aggregation_key, {
    aggregationKey: r.aggregation_key,
    chosen: r.chosen,
    chosenSource: r.chosen_source as GarmentChoice['chosenSource'],
    state: r.state as GarmentChoice['state'],
    reason: r.reason,
    repairs: r.repairs,
  }]));
}

/**
 * Record proposed choices, leaving anything a designer edited alone.
 *
 * Returns how many were written and how many were left, so a caller can say
 * "three proposed, two kept" rather than reporting a silent partial.
 */
export async function storeProposed(
  tx: OrgTx,
  input: {
    orgId: string; scriptId: string; costumeKey: string;
    outcomes: readonly {
      key: string; item: string; chosen: SpecifiedAttribute[];
      rejected: string[]; repairs: number; emptyBatch?: boolean;
      categoryLabelled?: boolean; declineReason?: string;
    }[];
  },
): Promise<{
  written: number; keptEdited: number; rejected: number;
  emptyBatch: number; labelled: number;
}> {
  let written = 0;
  let keptEdited = 0;
  let rejected = 0;
  let emptyBatch = 0;
  let labelled = 0;
  for (const outcome of input.outcomes) {
    /*
     * A REJECTED PROPOSAL IS A ROW, NOT AN ABSENCE.
     *
     * The words the model asked for and we could not hold are written into
     * `reason`. Dropping them would leave the garment looking un-proposed, the
     * renderer would pick a colour anyway, and the screen would say "nothing
     * chosen yet" as though nobody had asked — the inconsistency this feature
     * exists to remove, with a feature on top that looks like it works.
     */
    const isRejected = outcome.rejected.length > 0;
    /*
     * AN EMPTY BATCH OUTRANKS AN EMPTY GARMENT.
     *
     * A garment with no attribute inside a productive call is ordinary. The
     * same garment inside a call that chose nothing for anything is the shape
     * that hid a completely wrong prompt behind a perfect hit rate, so it is
     * recorded as its own state and can be counted later.
     */
    const isEmptyBatch = outcome.emptyBatch === true && !isRejected;
    /*
     * `not_applicable` REUSED, not a fifth state. The spec's fourth state is
     * "this entry cannot hold an attribute", and a cigarette the extraction
     * labelled `prop` is exactly that — the classifier is still out of scope,
     * but a label the extraction wrote is not a classification we made.
     */
    const isLabelled = outcome.categoryLabelled === true;
    if (isRejected) rejected += 1;
    if (isEmptyBatch) emptyBatch += 1;
    if (isLabelled) labelled += 1;
    const state = isLabelled ? 'not_applicable'
      : isRejected ? 'proposal_rejected'
      : isEmptyBatch ? 'proposal_empty' : 'chosen';
    const reason = isLabelled
      ? 'the extraction labelled this as not clothing, so no attribute was '
        + 'proposed. Nothing here classified it — the label is the script '
        + "breakdown's own."
      : isRejected
      ? `the model asked for ${outcome.rejected.join(', ')}, which this `
        + `production's vocabulary does not hold. Add the term, or choose by hand.`
      : isEmptyBatch
        ? 'the model chose nothing for any garment in this call, and gave the '
          + `reason "${outcome.declineReason ?? 'unstated'}". Not retried: an empty `
          + 'answer is a position, and a retry would hide how often it happens.'
        : null;
    /*
     * THE USABLE PART IS KEPT EVEN WHEN THE REST WAS REFUSED.
     *
     * The model asks for `wool` and `chartreuse`; we hold one of them.
     * Discarding `wool` because its neighbour failed would be a new silent
     * partial inside the mechanism built to end silent partials.
     */
    const valueless = isEmptyBatch || isLabelled;
    const chosen = valueless ? null : tx.json(outcome.chosen as never);
    const source = valueless ? null : 'proposed';

    /*
     * `WHERE chosen_source IS DISTINCT FROM 'user_edited'` on the DO UPDATE,
     * so the refusal to overwrite is enforced by the statement rather than by a
     * read-then-write that another request can interleave with.
     */
    const rows = await tx<{ id: string }[]>`
      insert into garment_choices (
        org_id, script_id, costume_key, aggregation_key,
        chosen, chosen_source, state, reason, repairs
      ) values (
        ${input.orgId}::uuid, ${input.scriptId}::uuid, ${input.costumeKey},
        ${outcome.key}, ${chosen}, ${source}, ${state}, ${reason}, ${outcome.repairs}
      )
      on conflict (script_id, costume_key, aggregation_key) do update
        set chosen = excluded.chosen,
            chosen_source = excluded.chosen_source,
            state = excluded.state,
            reason = excluded.reason,
            repairs = excluded.repairs,
            updated_at = now()
        where garment_choices.chosen_source is distinct from 'user_edited'
      returning id`;
    if (rows.length > 0) written += 1; else keptEdited += 1;
  }
  return { written, keptEdited, rejected, emptyBatch, labelled };
}

/**
 * Record a designer's decision. Outranks a proposal and is never replaced by one.
 *
 * `chosen` of `[]` is a legitimate value — the designer removed everything —
 * and is stored as `[]` rather than NULL for that reason.
 */
export async function storeEdited(
  tx: OrgTx,
  input: {
    orgId: string; scriptId: string; costumeKey: string;
    aggregationKey: string; chosen: readonly SpecifiedAttribute[];
  },
): Promise<void> {
  await tx`
    insert into garment_choices (
      org_id, script_id, costume_key, aggregation_key, chosen, chosen_source, state
    ) values (
      ${input.orgId}::uuid, ${input.scriptId}::uuid, ${input.costumeKey},
      ${input.aggregationKey}, ${tx.json(input.chosen as never)}, 'user_edited', 'chosen'
    )
    on conflict (script_id, costume_key, aggregation_key) do update
      set chosen = excluded.chosen,
          chosen_source = 'user_edited',
          state = 'chosen',
          reason = null,
          updated_at = now()`;
}
