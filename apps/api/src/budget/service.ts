/**
 * One place that answers "what does this script's wardrobe cost".
 *
 * The routes below it are thin. That is deliberate for the same reason
 * `loadBreakdown` exists: two code paths assembling a budget would drift, and
 * the drift would show up as a panel and an export disagreeing about a number
 * a producer is reading off a screen.
 */
import { isCommitted } from './aggregate.js';
import { standings, tierOf, type CharacterStanding } from './tiers.js';

import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';
import { readLog } from '../breakdown/store.js';
import { resolveSceneRef } from '../breakdown/orphans.js';
import type { Operation } from '../breakdown/types.js';
import { deriveCostumes, type Costume, type UserBoundaries } from './costumes.js';
import { estimateBudget, type BudgetResult, type NotCosted, type RateCard } from './estimate.js';
import { statesFor } from '../images/states-store.js';
import { shootTimeFor, type ShootTimeReport } from './shoot-time.js';
import { garmentChoices, undecidedSlots } from './choices.js';
import { tagsByScene } from '../breakdown/tags.js';

export interface StoredLook {
  costumeKey: string;
  character: string;
  /*
   * NO SCENE KEYS HERE, DELIBERATELY.
   *
   * The stored column exists and is derived, but this interface used to carry
   * it under the same name as `Costume.sceneRowIds` — which holds ROW UUIDS,
   * correctly and on purpose. Two fields, one name, opposite rules: a reader
   * seeing uuids in the first concludes the second may hold them too, and that
   * is exactly the conclusion that put row uuids in the column.
   *
   * Nothing read it. Removing it is cheaper than disambiguating it.
   */
  /** The AGGREGATE outfit: one entry per garment, with how many draws named it. */
  items: { item: string; complexity: string; sourcing: string; support?: number }[];
  /** Every draw's raw answer, kept so the range can be recosted at today's rates. */
  drawItems: { item: string; complexity: string; sourcing: string }[][];
  notes: string | null;
  confidence: number | null;
  status: 'ok' | 'failed' | 'invalid';
  truncatedChars: number;
  /** Why it was refused, written at the same moment as the status. */
  violations: { code: string; field: string; detail: string }[];
  /** How many times this span was asked, accepted, and refused. */
  draws: number;
  acceptedDraws: number;
  refusedDraws: number;
  /**
   * Mean support ratio across the accepted draws, 0..1.
   *
   * EMPIRICAL, and that is the point. Every confidence this system has shown a
   * user until now was the model reporting on itself, and that number has been
   * caught mismeasuring three times here. This one is a count of what our own
   * calls agreed on. Null means not measured — a look asked once — and
   * deliberately not 1.0, because one draw agreeing with itself is not
   * agreement.
   */
  agreement: number | null;
}

/**
 * How many draws this look's items were counted from.
 *
 * ONE, for a row written before draws were counted. `acceptedDraws` is 0 there,
 * and dividing by it would make every garment on every legacy row a minority of
 * nothing — every costume `all_contingent`, every total zero, silently. A row
 * with no draw count is a row asked once, which is exactly what it was.
 */
function drawsBehind(look: Pick<StoredLook, 'acceptedDraws'>): number {
  return Math.max(1, look.acceptedDraws);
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
    const scene = resolveSceneRef(op.body.at, scenes);
    /*
     * STILL DECLINED, and deliberately unchanged — see `tags.ts`. The skip is
     * correct; what was missing is that nothing recorded it. `orphanedOperations()`
     * walks this same log with this same function and names what did not land.
     */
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
    costume_principal: string; costume_supporting: string; costume_incidental: string;
    principal_count: number; buffer_bps: number; total_budget: string | null;
    source: 'user' | 'seed'; shoot_eighths_per_day: number | null;
  }[]>`
    select version, currency, costume_principal, costume_supporting, costume_incidental,
           principal_count, buffer_bps, total_budget, source, shoot_eighths_per_day
    from rate_cards where project_id = ${projectId}::uuid
    order by version desc limit 1`;
  if (row === undefined) return null;
  return {
    version: row.version,
    currency: row.currency,
    costume: {
      principal: Number(row.costume_principal),
      supporting: Number(row.costume_supporting),
      incidental: Number(row.costume_incidental),
    },
    principalCount: row.principal_count,
    bufferBps: row.buffer_bps,
    totalBudget: row.total_budget === null ? null : Number(row.total_budget),
    shootEighthsPerDay: row.shoot_eighths_per_day,
    source: row.source,
  };
}

export async function storedLooks(tx: OrgTx, scriptId: string): Promise<StoredLook[]> {
  const rows = await tx<{
    costume_key: string; character: string;
    items: StoredLook['items']; notes: string | null; confidence: string | null;
    status: StoredLook['status']; truncated_chars: number;
    violations: StoredLook['violations'] | null;
    draws: number; refused_draws: number; accepted_draws: number;
    agreement: string | null; draw_items: StoredLook['drawItems'] | null;
  }[]>`
    select costume_key, "character", items, notes, confidence, status,
           truncated_chars, violations, draws, refused_draws, accepted_draws,
           agreement, draw_items
    from costume_looks where script_id = ${scriptId}::uuid and is_current`;
  return rows.map((r) => ({
    costumeKey: r.costume_key,
    character: r.character,
    items: r.items ?? [],
    drawItems: r.draw_items ?? [],
    notes: r.notes,
    confidence: r.confidence === null ? null : Number(r.confidence),
    status: r.status,
    truncatedChars: r.truncated_chars,
    violations: r.violations ?? [],
    draws: r.draws,
    acceptedDraws: r.accepted_draws,
    refusedDraws: r.refused_draws,
    agreement: r.agreement === null ? null : Number(r.agreement),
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
   * AGREEMENT ACROSS DRAWS, 0..1 — the confidence that gets shown.
   *
   * It replaces the model's self-reported `confidence`, which is kept above for
   * provenance and no longer ranks anything. This codebase has caught a
   * self-reported number mismeasuring three separate times; a count of what our
   * own repeated calls agreed on cannot flatter itself the same way.
   *
   * Null means not measured — a look asked once — never 1.0.
   */
  agreement: number | null;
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
  /** The cast standing that set every tier, so a reader can check the tiering. */
  cast: Map<string, CharacterStanding>;
  /** Eighths x the production's pace. Its own field: this is time, not money. */
  shootTime: ShootTimeReport;
  /**
   * Slots where the script offers a choice nobody has made. REPORTED, and the
   * costume is still costed — see the note at the loop below for why.
   */
  undecidedChoices: {
    costumeId: string; character: string;
    slots: { item: string; alternatives: string[] }[];
  }[];
}> {
  const { scenes, log } = await loadBreakdown(tx, input.scriptId);
  const spans = deriveCostumes(scenes, await userBoundaries(tx, input.scriptId, scenes, log));
  const looks = new Map((await storedLooks(tx, input.scriptId)).map((l) => [l.costumeKey, l]));
  // Keyed by costume, so a costume's extra states are one lookup rather than a
  // query per row.
  const states = await statesFor(tx, { scriptId: input.scriptId });
  // Garment choices come from the SAME log every other edit lives in.
  const choices = garmentChoices(log);
  const rateCard = await currentRateCard(tx, input.projectId);

  const views: CostumeView[] = spans.map((c) => {
    const look = looks.get(c.id) ?? null;
    return {
      ...c,
      look,
      confidence: look?.confidence ?? null,
      agreement: look?.agreement ?? null,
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
          // Closed vocabulary, so the UI can order layers and the image
          // pipeline can compose them. `unspecified` when nothing said.
          layer: (i as { layer?: string }).layer ?? 'unspecified',
          complexity: i.complexity as Costume['garments'][number]['complexity'],
          sourcing: i.sourcing as Costume['garments'][number]['sourcing'],
          /*
           * TWO WAYS TO BE A MAYBE, and both land here.
           *
           * The model SAID SO — "hat (if specified in any scene)" — or the
           * model DID NOT AGREE WITH ITSELF: named in 2 of 5 draws. The second
           * is the one worth having, because a garment that turns up in a
           * minority of draws is one the model invented on that occasion and
           * until now it was costed at full rate with nothing distinguishing it
           * from a coat the script names outright.
           *
           * Derived at read time rather than stored, so the rule has one
           * spelling. `support` is what is stored, because it is the
           * measurement; committed-or-not is a judgement about it.
           */
          contingent: !isCommitted({
            item: i.item,
            support: i.support ?? drawsBehind(look),
            draws: drawsBehind(look),
          }),
          support: i.support ?? null,
          draws: look.acceptedDraws,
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
  /** Slots the script offers a choice on that nobody has resolved. See below. */
  const undecidedChoices: {
    costumeId: string; character: string;
    slots: { item: string; alternatives: string[] }[];
  }[] = [];
  const costable: Costume[] = [];
  for (const v of views) {
    /*
     * UNRESOLVED CHOICES ARE REPORTED, NOT EXCLUDED — and that is a deliberate
     * retreat from the design, on evidence.
     *
     * The intent was: "ankle boots or flats" is one slot with two candidates,
     * and until somebody picks, the costume has no definite contents and is not
     * costed. That is still the right rule. It is not shippable yet, because
     * THE EXTRACTION IS NOT GOOD ENOUGH TO GATE MONEY ON.
     *
     * NOT because the extraction is noisy — that was the first reason given and
     * it is not the load-bearing one. THE TOTAL DOES NOT DEPEND ON GARMENTS.
     * Since the budget restructure a costume costs `tierFor(costume) × rate`,
     * from the parser's cast structure, so an unresolved garment choice cannot
     * move the total by one paisa. Gating on it is abstention on a question the
     * total never asked.
     *
     * And it would UNDO the restructure: measured, excluding every costume with
     * an unresolved choice removes 76 of 90 and drops the wardrobe budget to
     * 16% of its true value — a costume reading as free because a model did not
     * describe it well enough, which is the exact failure the excluding branch
     * of NotCosted was emptied to remove.
     *
     * So the slots are listed where a person can see and resolve them, the
     * total stays computable, and the moment extraction can tell an offered
     * choice from an invented one this becomes `continue` again. `choice_not_made`
     * stays in the NotCosted union for that day.
     */
    const undecided = undecidedSlots(v.look?.items ?? [], choices.get(v.id));
    if (undecided.length > 0) {
      undecidedChoices.push({
        costumeId: v.id,
        character: v.character,
        slots: undecided,
      });
    }
    if (v.look === null || v.look.status === 'ok') { costable.push(v); continue; }
    notCosted.push({
      costumeId: v.id,
      character: v.character,
      sceneCount: v.sceneRowIds.length,
      reason: v.look.status === 'invalid' ? 'look_invalid' : 'look_failed',
      detail: refusalDetail(v.look),
    });
  }

  /*
   * THE CAST STRUCTURE IS THE PRICE NOW.
   *
   * Computed from the breakdown, once, and handed to the estimator as a
   * function. Everything in it — who speaks, in which scenes, in what order —
   * is the parser's and identical on every run, which is what makes the total
   * reproducible rather than merely stable.
   */
  const cast = standings(scenes, rateCard?.principalCount ?? 0);

  return {
    costumes: views,
    /*
     * CONDITION STATES, read once and passed in.
     *
     * A costume with none — which is every costume until a human adds one —
     * gets an empty array and prices exactly as it did before this existed.
     * That is the property the before/after comparison asserts.
     */
    budget: estimateBudget(
      costable, rateCard, notCosted,
      (c) => tierOf(c, cast),
      (c) => states.get(c.id) ?? [],
    ),
    rateCard,
    scenes,
    cast,
    /*
     * TIME, IN ITS OWN FIELD, beside the money and never inside it.
     *
     * A shooting day and a costume cost are different currencies with different
     * rates behind them, and a renderer that had to pick them apart from one
     * object would eventually add one to the other.
     */
    undecidedChoices,
    shootTime: shootTimeFor({
      scenes,
      eighthsPerDay: rateCard?.shootEighthsPerDay ?? null,
      tagsByScene: tagsByScene(log, scenes),
    }),
  };
}
