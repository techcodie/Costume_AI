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
  state: 'chosen' | 'not_applicable';
  reason: string | null;
}

/** Every choice recorded for one costume, by aggregation key. */
export async function choicesFor(
  tx: OrgTx, input: { scriptId: string; costumeKey: string },
): Promise<Map<string, GarmentChoice>> {
  const rows = await tx<{
    aggregation_key: string; chosen: SpecifiedAttribute[] | null;
    chosen_source: string | null; state: string; reason: string | null;
  }[]>`
    select aggregation_key, chosen, chosen_source, state, reason
    from garment_choices
    where script_id = ${input.scriptId}::uuid and costume_key = ${input.costumeKey}`;
  return new Map(rows.map((r) => [r.aggregation_key, {
    aggregationKey: r.aggregation_key,
    chosen: r.chosen,
    chosenSource: r.chosen_source as GarmentChoice['chosenSource'],
    state: r.state as GarmentChoice['state'],
    reason: r.reason,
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
    choices: readonly { key: string; chosen: SpecifiedAttribute[] }[];
  },
): Promise<{ written: number; keptEdited: number }> {
  let written = 0;
  let keptEdited = 0;
  for (const choice of input.choices) {
    /*
     * `WHERE chosen_source IS DISTINCT FROM 'user_edited'` on the DO UPDATE,
     * so the refusal to overwrite is enforced by the statement rather than by a
     * read-then-write that another request can interleave with.
     */
    const rows = await tx<{ id: string }[]>`
      insert into garment_choices (
        org_id, script_id, costume_key, aggregation_key, chosen, chosen_source, state
      ) values (
        ${input.orgId}::uuid, ${input.scriptId}::uuid, ${input.costumeKey},
        ${choice.key}, ${tx.json(choice.chosen as never)}, 'proposed', 'chosen'
      )
      on conflict (script_id, costume_key, aggregation_key) do update
        set chosen = excluded.chosen,
            chosen_source = 'proposed',
            updated_at = now()
        where garment_choices.chosen_source is distinct from 'user_edited'
      returning id`;
    if (rows.length > 0) written += 1; else keptEdited += 1;
  }
  return { written, keptEdited };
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
