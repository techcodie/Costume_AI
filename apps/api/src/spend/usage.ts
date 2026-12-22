/**
 * WHAT HAS BEEN SPENT. The receipt, and the reason it is its own table.
 *
 * ── THE GAP THIS CLOSES ──
 *
 * Every charge this product has ever made was recorded in
 * `.local/spend-ledger.jsonl` — a file on one developer's machine. `usage_events`
 * has been declared in the schema since the beginning and was **never written
 * and never read**. So a user saw an estimate before each run and could never
 * see what they had spent. The ceiling protected them; the receipt did not
 * exist for them.
 *
 * That becomes urgent the moment images ship: an image is ~$0.05 against
 * ~$0.0002 for a scene analysis, two orders of magnitude, on a button somebody
 * presses per costume.
 *
 * ── WHY NOT JUST SUM `scene_analyses.cost_usd` ──
 *
 * Because that undercounts, in exactly the case that matters most.
 *
 * §4: A WRITE THAT FAILS AFTER THE MODEL RAN HAS ALREADY SPENT THE MONEY. It
 * has happened here — a constraint rejected the corrected key and rolled back a
 * transaction whose model call had already been billed $0.0168. There is no
 * `scene_analyses` row for that spend and there never will be, so a total
 * derived from domain rows reports less than the card was charged.
 *
 * A separate record of "money left the building", written at the moment it
 * left, is the only thing that can be right about that.
 *
 * ── AND WHY IT IS WRITTEN ON ITS OWN CONNECTION ──
 *
 * A usage row written inside the caller's transaction rolls back with it, which
 * would reproduce the exact bug it exists to catch. So `recordUsage` takes the
 * POOL and not the transaction, and its write commits independently of whatever
 * the caller is doing.
 *
 * The consequence is deliberate and worth naming: **a rolled-back operation
 * still shows up in the spend total.** That is correct. The money is gone
 * whether or not the rows landed, and a total that pretended otherwise would be
 * a nicer number and a false one.
 */
import type postgres from 'postgres';

import { ORG_SETTING } from '../org-context.js';

/**
 * WHAT THE MONEY WAS SPENT ON.
 *
 * `attribute_choice` is its own kind rather than folded into `look`. It was
 * booked as a look for one commit because there were only three values, and
 * the consequence was that the per-kind breakdown attributed attribute
 * proposals to look extraction — a cost breakdown that misattributes is a cost
 * breakdown that is wrong exactly when somebody needs it, and it is wrong
 * quietly.
 *
 * `research`, `ask` and `transcription` are Update 5's AI features (Prompt
 * 10). They are the kinds the monthly AI budget counts (`ai-budget.ts`), with
 * `video_analysis`: sir's 7 December Video Analysis (its analysis, speaker
 * estimate and script, routes/video-analyses.ts), and `speech`: answers read
 * aloud in OpenAI's voice (routes/speech.ts, sir's 20 December point).
 *
 * `heading_hint` is the one small call an upload may make when the parser
 * cannot read a script's headings (heading-hints.ts). It is on no domain row.
 */
export type UsageKind = 'analysis' | 'look' | 'image' | 'attribute_choice' | 'research' | 'ask' | 'transcription' | 'video_analysis' | 'speech' | 'heading_hint';

export interface UsageRecord {
  orgId: string;
  kind: UsageKind;
  inputTokens: number | null;
  outputTokens: number | null;
  /** NULL is UNKNOWN — a model with no price on file, never zero. */
  costUsd: number | null;
}

/**
 * Record money spent. NEVER THROWS.
 *
 * A failure to write the receipt must not fail the operation the user asked
 * for — they would lose the work AND still be billed. It reports to stderr
 * instead, because a silently missing receipt is the thing this file exists to
 * stop, and "reported but not fatal" is the only honest position for a
 * bookkeeping write.
 */
export async function recordUsage(
  sql: postgres.Sql, record: UsageRecord,
): Promise<void> {
  try {
    await sql.begin(async (tx) => {
      // Its own org context: this is a separate transaction, and RLS applies to
      // it exactly as to every other write. `app.current_org()` RAISES when
      // unset, so forgetting this would fail loudly rather than write nothing.
      await tx`select set_config(${ORG_SETTING}, ${record.orgId}, true)`;
      await tx`
        insert into usage_events (org_id, kind, tokens_in, tokens_out, cost_usd)
        values (${record.orgId}::uuid, ${record.kind},
                ${record.inputTokens}, ${record.outputTokens}, ${record.costUsd})`;
    });
  } catch (error) {
    process.stderr.write(
      `⚠ usage not recorded (${record.kind}, $${record.costUsd ?? 'UNKNOWN'}): `
      + `${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}

export interface SpendTotal {
  /** Sum of every recorded charge. Null when nothing has been recorded. */
  totalUsd: number | null;
  /** Charges whose cost is UNKNOWN — a model with no price on file. */
  unpricedEvents: number;
  byKind: { kind: string; events: number; usd: number | null }[];
  /**
   * WHAT THE DOMAIN ROWS SAY, for comparison.
   *
   * Every table a priced kind saves its work in carries its own `cost_usd`:
   * `scene_analyses` (analysis), `costume_looks` (look), for images
   * `costume_images` (0026), `design_request_concepts` (0081),
   * `moodboard_image_edits` (0087) and `image_generations` (0127), and for
   * transcription `transcription_jobs` (0127). If the charges for those kinds differ from
   * the sum on those rows, money was spent whose work did not land — a real
   * event with a §4 entry behind it, and the only place it can be seen. The two
   * are reported side by side rather than reconciled, because a reconciliation
   * would have to choose one, and the interesting fact is the gap.
   *
   * Counting only the first two tables reported every KEPT image as "spent on
   * work that did not save" (Update 2, Prompt 2b, E): the alarm fired on
   * success, which teaches a person to ignore it.
   */
  recordedOnRowsUsd: number | null;
  /**
   * The compared charges minus `recordedOnRowsUsd`, or null when either side
   * is UNKNOWN. Compared charges are the kinds in `KIND_HOMES`.
   */
  unaccountedUsd: number | null;
  /**
   * Charges whose kind saves no cost on any row (`attribute_choice`: the
   * proposal is stored as choices, not as a priced row), so they cannot be
   * compared. Reported, never folded into the unaccounted gap — a gap the
   * rows cannot close would be an alarm that is always on.
   */
  uncomparedUsd: number | null;
  /** Ledger begins when recording began. Null means nothing recorded yet. */
  since: string | null;
}

/**
 * The kinds whose work is saved on a row that carries its own `cost_usd`, and
 * where. A new kind goes here when its table records cost; until then it is
 * reported as `uncomparedUsd`.
 */
export const KIND_HOMES: Readonly<Record<string, readonly string[]>> = {
  analysis: ['scene_analyses'],
  look: ['costume_looks'],
  image: ['costume_images', 'design_request_concepts', 'moodboard_image_edits', 'image_generations'],
  transcription: ['transcription_jobs'],
};

export async function spendFor(
  tx: postgres.TransactionSql<Record<string, never>>,
): Promise<SpendTotal> {
  const events = await tx<{
    kind: string; events: string; usd: string | null; unpriced: string;
  }[]>`
    select kind, count(*)::text as events, sum(cost_usd)::text as usd,
           count(*) filter (where cost_usd is null)::text as unpriced
    from usage_events group by kind order by kind`;

  const [span] = await tx<{ since: string | null }[]>`
    select to_json(min(ts))#>>'{}' as since from usage_events`;

  const [rows] = await tx<{ usd: string | null }[]>`
    select (coalesce((select sum(cost_usd) from scene_analyses), 0)
          + coalesce((select sum(cost_usd) from costume_looks), 0)
          + coalesce((select sum(cost_usd) from costume_images), 0)
          + coalesce((select sum(cost_usd) from design_request_concepts), 0)
          + coalesce((select sum(cost_usd) from moodboard_image_edits), 0)
          + coalesce((select sum(cost_usd) from image_generations), 0)
          + coalesce((select sum(cost_usd) from transcription_jobs), 0))::text as usd`;

  const sumOf = (list: readonly { usd: string | null }[]): number | null => list.reduce<number | null>((sum, e) => {
    if (e.usd === null) return sum;
    return (sum ?? 0) + Number(e.usd);
  }, list.length === 0 ? null : 0);
  const total = sumOf(events);
  const compared = sumOf(events.filter((e) => e.kind in KIND_HOMES));
  const uncompared = sumOf(events.filter((e) => !(e.kind in KIND_HOMES)));

  const onRows = rows?.usd == null ? null : Number(rows.usd);

  return {
    totalUsd: total,
    unpricedEvents: events.reduce((n, e) => n + Number(e.unpriced), 0),
    byKind: events.map((e) => ({
      kind: e.kind,
      events: Number(e.events),
      usd: e.usd === null ? null : Number(e.usd),
    })),
    recordedOnRowsUsd: onRows,
    unaccountedUsd: total === null || onRows === null
      ? null
      // Rounded at the eighth decimal: cost_usd is numeric(12,8) and float
      // subtraction otherwise reports 3e-17 as an unaccounted charge.
      : Number(((compared ?? 0) - onRows).toFixed(8)),
    uncomparedUsd: uncompared,
    since: span?.since ?? null,
  };
}
