/**
 * READING AND WRITING CONDITION STATES.
 *
 * ── A STATE IS CREATED BY A HUMAN, ALWAYS ──
 *
 * The script saying "his shirt is soaked in blood" is EVIDENCE that a state
 * exists. It is not a decision about which states to build — whether you need
 * blood stage one and two or just one, whether the stunt copy is its own state
 * or a multiple of an existing one, whether the burned version is worth
 * building at all. Those are design and budget calls.
 *
 * So the write path takes a `createdBy` user and there is no other way in.
 * The extraction has no reference to this module; `stateEvidence` below reads
 * scene text and returns quotes, and writes nothing. That is enforced by a
 * test, not by this comment.
 *
 * ── AND THE NAME COMES FROM THE VOCABULARY ──
 *
 * Free text gives `bloodstained` and `blood-stained` as two states with
 * nothing able to tell they are one — the identity problem this codebase has
 * paid for five times. The vocabulary grows by an authored act, exactly like
 * colour, and a name outside it is refused with the word named.
 */
import type { OrgTx } from '../org-context.js';
import type { GarmentState } from '../budget/states.js';

export class StateNameRejected extends Error {
  constructor(readonly word: string) {
    super(
      `"${word}" is not in this production's condition vocabulary. Add the term `
      + 'as a recorded act, or choose an existing one — free text would give you '
      + '"bloodstained" and "blood-stained" as two states with nothing able to '
      + 'tell they are one.',
    );
    this.name = 'StateNameRejected';
  }
}

/** Every stored state for a script, grouped by costume. */
export async function statesFor(
  tx: OrgTx, input: { scriptId: string },
): Promise<Map<string, GarmentState[]>> {
  const rows = await tx<{
    costume_key: string; aggregation_key: string;
    state_name: string; multiples: number; note: string | null;
  }[]>`
    select costume_key, aggregation_key, state_name, multiples, note
    from garment_states
    where script_id = ${input.scriptId}::uuid
    order by costume_key, aggregation_key, state_name`;

  const out = new Map<string, GarmentState[]>();
  for (const r of rows) {
    const at = out.get(r.costume_key) ?? [];
    at.push({
      aggregationKey: r.aggregation_key,
      stateName: r.state_name,
      multiples: r.multiples,
      note: r.note,
    });
    out.set(r.costume_key, at);
  }
  return out;
}

/**
 * Create or update one state. A HUMAN ACT — `createdBy` is required.
 *
 * `multiples` of 0 is not "no state"; it is a caller mistake. A state that
 * exists and costs nothing is a state somebody should have deleted, and the
 * database CHECK refuses it too.
 */
export async function writeState(
  tx: OrgTx,
  input: {
    orgId: string;
    scriptId: string;
    costumeKey: string;
    aggregationKey: string;
    stateName: string;
    multiples: number;
    note: string | null;
    createdBy: string;
    /** The production's condition words. A name outside them is refused. */
    permitted: readonly string[];
  },
): Promise<void> {
  const name = input.stateName.trim().toLowerCase();
  if (!input.permitted.map((w) => w.toLowerCase()).includes(name)) {
    throw new StateNameRejected(input.stateName);
  }
  const multiples = Math.max(1, Math.floor(input.multiples));

  await tx`
    insert into garment_states (
      org_id, script_id, costume_key, aggregation_key,
      state_name, multiples, note, created_by
    ) values (
      ${input.orgId}::uuid, ${input.scriptId}::uuid, ${input.costumeKey},
      ${input.aggregationKey}, ${name}, ${multiples}, ${input.note},
      ${input.createdBy}::uuid
    )
    on conflict (script_id, costume_key, aggregation_key, state_name)
    do update set multiples = ${multiples}, note = ${input.note}, updated_at = now()`;
}

/** Remove a state. Deleting is as much a decision as creating. */
export async function deleteState(
  tx: OrgTx,
  input: {
    scriptId: string; costumeKey: string; aggregationKey: string; stateName: string;
  },
): Promise<void> {
  await tx`
    delete from garment_states
    where script_id = ${input.scriptId}::uuid
      and costume_key = ${input.costumeKey}
      and aggregation_key = ${input.aggregationKey}
      and state_name = ${input.stateName.trim().toLowerCase()}`;
}

/**
 * Words in scene text that suggest a garment is in some state.
 *
 * DETERMINISTIC and literal — the parser is the product. A model here would
 * put a guess between a costume director and their own script.
 */
const EVIDENCE = [
  'blood', 'bloody', 'bloodied', 'soaked', 'drenched', 'wet', 'rain',
  'mud', 'muddy', 'torn', 'ripped', 'ragged', 'burned', 'burnt', 'singed',
  'charred', 'stained', 'dirty', 'filthy', 'dusty', 'sweat', 'sweaty',
] as const;

export interface StateEvidence {
  /** The word that matched. */
  word: string;
  /** The line it appeared in, quoted so a person judges it rather than us. */
  line: string;
  sceneKey: string;
}

/**
 * EVIDENCE THAT A STATE MIGHT EXIST. Creates nothing.
 *
 * ── WHY THIS RETURNS QUOTES AND NOT STATES ──
 *
 * "his shirt is soaked in blood" tells a designer something. Which states to
 * build from it — one bloodied version, or stage one and stage two, or a
 * stunt copy as well — is a budget decision worth hundreds of pounds, and the
 * script does not contain it.
 *
 * So this hands back the line and stops. A test asserts nothing on this path
 * can write, because a helpful future change would be one function call away
 * from creating states nobody asked for.
 */
export function stateEvidence(
  scenes: readonly { key: string; body: string }[],
): StateEvidence[] {
  const out: StateEvidence[] = [];
  for (const scene of scenes) {
    for (const line of scene.body.split('\n')) {
      const lower = line.toLowerCase();
      for (const word of EVIDENCE) {
        /*
         * WORD BOUNDARIES, not substrings. `wet` inside `sweater` and `rain`
         * inside `training` are exactly the false positives that made the
         * garment-noun matcher wrong, and this is the same shape.
         */
        if (!new RegExp(`\\b${word}\\b`).test(lower)) continue;
        out.push({ word, line: line.trim(), sceneKey: scene.key });
        break;
      }
    }
  }
  return out;
}
