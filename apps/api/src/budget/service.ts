/**
 * One place that answers "what does this script's wardrobe cost".
 *
 * The routes below it are thin. That is deliberate for the same reason
 * `loadBreakdown` exists: two code paths assembling a budget would drift, and
 * the drift would show up as a panel and an export disagreeing about a number
 * a producer is reading off a screen.
 */
import { isContingent } from '@costume/llm';

import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';
import { readLog } from '../breakdown/store.js';
import type { Operation } from '../breakdown/types.js';
import { deriveCostumes, type Costume, type UserBoundaries } from './costumes.js';
import { estimateBudget, type BudgetResult, type NotCosted, type RateCard } from './estimate.js';

export interface StoredLook {
  costumeKey: string;
  character: string;
  sceneKeys: string[];
  items: { item: string; complexity: string; sourcing: string }[];
  notes: string | null;
  confidence: number | null;
  status: 'ok' | 'failed' | 'invalid';
  truncatedChars: number;
  /** Why it was refused, written at the same moment as the status. */
  violations: { code: string; field: string; detail: string }[];
  /** How many times this span was asked, and how many of those were refused. */
  draws: number;
  refusedDraws: number;
}

/**
 * The refusal, in one sentence a costume director can act on.
 *
 * Deliberately the validator's own `detail` rather than a re-worded version of
 * it: the validator names the offending string, and that string is the whole
 * point — "\"shirt over t-shirt\" is two garments in one entry" tells somebody
 * what happened, where "invalid outfit" tells them nothing and implies the
 * script is at fault.
 */
export function refusalDetail(
  look: Pick<StoredLook, 'status' | 'violations' | 'draws' | 'refusedDraws'>,
): string | null {
  const [first] = look.violations;
  if (first === undefined) {
    // An `invalid` row with no violations is one written before they were
    // recorded. Say that; do not run today's validator over an old answer and
    // present its verdict as the one that caused the refusal.
    return look.status === 'ok' ? null : 'refused before the reason was recorded';
  }
  const rest = look.violations.length - 1;
  const why = rest > 0 ? `${first.detail} (+${rest} more)` : first.detail;
  return `${drawCount(look)}${why}`;
}

/**
 * "refused 3 of 3 — " or "refused 1 of 3 — ", in front of the reason.
 *
 * The count changes what the sentence means. Refused on every draw says there
 * is something in this span the validator will not accept; refused on one says
 * the model wobbled and the script is blameless. A refusal without its
 * denominator invites the first reading for both.
 *
 * Empty for a row that predates the counting — `refusedDraws` is 0 there, and
 * "refused 0 of 1" is worse than saying nothing.
 */
function drawCount(look: Pick<StoredLook, 'draws' | 'refusedDraws'>): string {
  if (look.refusedDraws === 0) return '';
  return `refused ${look.refusedDraws} of ${look.draws} — `;
}

/**
 * The costume boundaries a person asserted, from the operation log.
 *
 * Resolved against the CURRENT parse the same way every other operation is —
 * fingerprint, then slug identity — so a correction survives a revision. A
 * boundary whose scene is gone is simply absent; it is not a conflict on the
 * breakdown, because the scenes are all still fine.
 */
export async function userBoundaries(
  tx: OrgTx, scriptId: string, scenes: readonly { id: string; fingerprint: string;
    slugFingerprint: string; slugOccurrence: number }[],
  /**
   * The already-read log, when the caller has one.
   *
   * Not an optimisation for its own sake: without it a budget request read the
   * operation log three times and scanned every scene twice, and on a CI runner
   * that was enough to time out an unrelated upload. See §9.
   */
  known?: readonly Operation[],
): Promise<UserBoundaries> {
  const log = known ?? await readLog(tx, scriptId);
  const splits = new Map<string, Set<string>>();
  const joins = new Map<string, Set<string>>();
  const undone = new Set(
    log.flatMap((o) => (o.body.kind === 'undo' ? [o.body.undoes] : [])),
  );

  for (const op of log) {
    if (undone.has(op.seq)) continue;
    if (op.body.kind !== 'costume_split' && op.body.kind !== 'costume_join') continue;
    const ref = op.body.at;
    const scene = scenes.find((s) => s.fingerprint === ref.fingerprint)
      ?? scenes.find((s) => s.slugFingerprint === ref.slugFingerprint
        && s.slugOccurrence === ref.slugOccurrence);
    if (scene === undefined) continue;
    const character = op.body.character.trim().toUpperCase();
    const target = op.body.kind === 'costume_split' ? splits : joins;
    const other = op.body.kind === 'costume_split' ? joins : splits;
    // A later assertion supersedes an earlier opposite one: the log is ordered
    // and the last thing the person said is what they mean.
    other.get(character)?.delete(scene.id);
    target.set(character, (target.get(character) ?? new Set()).add(scene.id));
  }
  return { splits, joins };
}

/** The current rate card, or null. Null is CANNOT ESTIMATE, never a default. */
export async function currentRateCard(
  tx: OrgTx, projectId: string,
): Promise<RateCard | null> {
  const [row] = await tx<{
    version: number; currency: string;
    design_simple: string; design_standard: string; design_complex: string;
    design_specialist: string; fabric_per_garment: string; tailoring_per_garment: string;
    rental_per_garment: string; buffer_bps: number; total_budget: string | null;
    source: 'user' | 'seed';
  }[]>`
    select version, currency, design_simple, design_standard, design_complex,
           design_specialist, fabric_per_garment, tailoring_per_garment,
           rental_per_garment, buffer_bps, total_budget, source
    from rate_cards where project_id = ${projectId}::uuid
    order by version desc limit 1`;
  if (row === undefined) return null;
  return {
    version: row.version,
    currency: row.currency,
    design: {
      simple: Number(row.design_simple),
      standard: Number(row.design_standard),
      complex: Number(row.design_complex),
      specialist: Number(row.design_specialist),
    },
    fabricPerGarment: Number(row.fabric_per_garment),
    tailoringPerGarment: Number(row.tailoring_per_garment),
    rentalPerGarment: Number(row.rental_per_garment),
    bufferBps: row.buffer_bps,
    totalBudget: row.total_budget === null ? null : Number(row.total_budget),
    source: row.source,
  };
}

export async function storedLooks(tx: OrgTx, scriptId: string): Promise<StoredLook[]> {
  const rows = await tx<{
    costume_key: string; character: string; scene_keys: string[];
    items: StoredLook['items']; notes: string | null; confidence: string | null;
    status: StoredLook['status']; truncated_chars: number;
    violations: StoredLook['violations'] | null;
    draws: number; refused_draws: number;
  }[]>`
    select costume_key, "character", scene_keys, items, notes, confidence, status,
           truncated_chars, violations, draws, refused_draws
    from costume_looks where script_id = ${scriptId}::uuid and is_current`;
  return rows.map((r) => ({
    costumeKey: r.costume_key,
    character: r.character,
    sceneKeys: r.scene_keys,
    items: r.items ?? [],
    notes: r.notes,
    confidence: r.confidence === null ? null : Number(r.confidence),
    status: r.status,
    truncatedChars: r.truncated_chars,
    violations: r.violations ?? [],
    draws: r.draws,
    refusedDraws: r.refused_draws,
  }));
}

export interface CostumeView extends Costume {
  /** The itemised outfit, when one has been asked for. */
  look: StoredLook | null;
  /**
   * How much the SCRIPT says about what this person wears, 0..1.
   *
   * Surfaced rather than buried: a low number is not a defect, it is the
   * feature. It is where a costume director's judgement is needed and where a
   * derived figure should be trusted least.
   */
  confidence: number | null;
  /**
   * THE ANSWER THAT ONLY HELD ON SOME DRAWS.
   *
   * A costume can be accepted and still be unstable: `refused 1 of 3` means the
   * model produced something the validator would not take, and the figure on
   * screen came from a different draw of the same question. That is worth
   * seeing on the row — it is not a refusal, so it does not belong in
   * `notCosted`, but it is not the same as an answer that came back clean.
   *
   * Null when the look was accepted first time or predates the counting.
   */
  unstable: { draws: number; refusedDraws: number } | null;
}

/**
 * Costumes with their looks attached, and the budget computed from them.
 *
 * A costume whose look was REFUSED by the validator is excluded from the total
 * and listed in `excluded` — a refused look has no costable outfit, but a total
 * that quietly covers fewer costumes than the production has is worse than one
 * that says so.
 */
export async function budgetFor(
  tx: OrgTx, input: { scriptId: string; projectId: string },
): Promise<{
  costumes: CostumeView[]; budget: BudgetResult; rateCard: RateCard | null;
  /** The breakdown this was computed from, so the caller need not reload it. */
  scenes: Awaited<ReturnType<typeof loadBreakdown>>['scenes'];
}> {
  const { scenes, log } = await loadBreakdown(tx, input.scriptId);
  const spans = deriveCostumes(scenes, await userBoundaries(tx, input.scriptId, scenes, log));
  const looks = new Map((await storedLooks(tx, input.scriptId)).map((l) => [l.costumeKey, l]));
  const rateCard = await currentRateCard(tx, input.projectId);

  const views: CostumeView[] = spans.map((c) => {
    const look = looks.get(c.id) ?? null;
    return {
      ...c,
      look,
      confidence: look?.confidence ?? null,
      unstable: look !== null && look.status === 'ok' && look.refusedDraws > 0
        ? { draws: look.draws, refusedDraws: look.refusedDraws }
        : null,
      /*
       * ONLY A LOOK IS A COSTING INPUT.
       *
       * This used to fall back to the per-scene garment union when no look
       * existed. That union is precisely the unit this feature ABANDONED: the
       * model names ~1.45 garments per scene out of a whole outfit, and
       * union-ing those partial views produced an eighteen-item "outfit". It is
       * not a weaker answer to the same question, it is an answer to a
       * different one — so costing on it produced a number with no defensible
       * meaning, silently, for any costume that had not been described.
       *
       * With no look the costume is UNDESCRIBED, which is what the total now
       * says. See the `not_described` reason.
       */
      garments: look !== null && look.status === 'ok'
        ? look.items.map((i) => ({
          character: c.character,
          item: i.item,
          complexity: i.complexity as Costume['garments'][number]['complexity'],
          sourcing: i.sourcing as Costume['garments'][number]['sourcing'],
          /*
           * Derived here, from the item text, rather than stored. The rule is
           * deterministic and it has to give the same answer at costing time
           * and in any report — two spellings of it would drift exactly the
           * way two budget assemblers would.
           */
          contingent: isContingent(i.item),
        }))
        : [],
    };
  });

  /*
   * A REFUSED LOOK HAS NO COSTABLE OUTFIT, and saying so is the whole point.
   *
   * A costume with NO look is passed through: it may still have garments from
   * the per-scene union, which is a weaker answer but a real one. If it has
   * none, estimateBudget takes it out itself and names it `not_described` —
   * done there rather than here so no caller can forget, because a costume
   * quietly worth zero is the failure this all exists to prevent.
   */
  const notCosted: NotCosted[] = [];
  const costable: Costume[] = [];
  for (const v of views) {
    if (v.look === null || v.look.status === 'ok') { costable.push(v); continue; }
    notCosted.push({
      costumeId: v.id,
      character: v.character,
      sceneCount: v.sceneKeys.length,
      reason: v.look.status === 'invalid' ? 'look_invalid' : 'look_failed',
      detail: refusalDetail(v.look),
    });
  }

  return {
    costumes: views, budget: estimateBudget(costable, rateCard, notCosted), rateCard, scenes,
  };
}
