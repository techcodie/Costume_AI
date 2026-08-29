/**
 * Assemble the summary from ONE breakdown load.
 *
 * The counting lives in `summary.ts` and is pure — given scenes, it returns
 * figures — so it is testable without a database and cannot quietly acquire a
 * query. This file is the part that talks to Postgres, and it is deliberately
 * thin for the same reason `budgetFor` is: two code paths assembling the same
 * page would drift, and the drift would show up as a summary and a contact
 * sheet disagreeing about a scene count.
 */
import { createHash } from 'node:crypto';

import { PARSER_VERSION } from '../reparse.js';
import type { OrgTx } from '../org-context.js';
import { breakdownKeyOf, loadBreakdown } from '../scene-dto.js';
import { deriveCostumes } from '../budget/costumes.js';
import { standings, tierOf } from '../budget/tiers.js';
import { currentRateCard, userBoundaries } from '../budget/service.js';
import { countTagged, tagsByScene } from '../breakdown/tags.js';
import { shootTimeFor } from '../budget/shoot-time.js';
import { summarise, type ProductionSummary } from './summary.js';

export async function summaryFor(
  tx: OrgTx, input: { scriptId: string; projectId: string },
): Promise<ProductionSummary | null> {
  const [script] = await tx<{ filename: string | null; page_count: number | null }[]>`
    select filename, page_count from scripts where id = ${input.scriptId}::uuid`;
  if (script === undefined) return null;

  const { scenes, log, conflicts } = await loadBreakdown(tx, input.scriptId);

  const summary = summarise({
    scriptId: input.scriptId,
    filename: script.filename,
    pageCount: script.page_count,
    scenes,
    operations: log.length,
    conflicts: conflicts.length,
    currentParserVersion: PARSER_VERSION,
    /*
     * TAGGED, NOT DETECTED. Replayed from the same append-only log every other
     * edit lives in, so a tag survives a re-parse and undoes like a merge.
     * Nothing enters this count without a person behind it.
     */
    taggedMusicScenes: countTagged(tagsByScene(log, scenes), 'music'),
  });

  /*
   * COSTUMES AND TIERS, from the same derivation the budget uses.
   *
   * No rate card is consulted: a tier is a fact about the cast, and the rate
   * card only turns tiers into money. The summary can therefore answer "how
   * many principal costumes" for a production that has entered no rates at
   * all — which is most of them, on the day they upload.
   *
   * `principalCount` still comes from the card when there is one, because that
   * boundary IS the production's. With no card, nobody has said where the leads
   * end, so nothing is a principal and the page is not inventing a lead.
   */
  const rateCard = await currentRateCard(tx, input.projectId);

  /*
   * SHOOT TIME, from the same breakdown and the same rate card. Its own field,
   * beside the counts rather than inside them: a duration is not a count, and
   * unlike everything above it it depends on a number the PRODUCTION supplied.
   */
  summary.shootTime = shootTimeFor({
    scenes,
    eighthsPerDay: rateCard?.shootEighthsPerDay ?? null,
    tagsByScene: tagsByScene(log, scenes),
  });

  const boundaries = await userBoundaries(tx, input.scriptId, scenes, log);
  const costumes = deriveCostumes(scenes, boundaries);
  const cast = standings(scenes, rateCard?.principalCount ?? 0);
  for (const costume of costumes) {
    summary.costumes.total += 1;
    summary.costumes[tierOf(costume, cast)] += 1;
  }

  /*
   * THE MODEL-DERIVED PROVENANCE, kept apart from every count above.
   *
   * Read from the analyses rather than from the scenes so a mismatch is
   * visible: an analysis whose parser_version differs from the one running is
   * describing boundaries that may have moved, and that is exactly the thing a
   * summary must surface rather than average away.
   */
  const analyses = await tx<{
    provider: string; prompt_version: string; parser_version: string | null; n: string;
  }[]>`
    select provider, prompt_version, parser_version, count(*)::text as n
    from scene_analyses
    where script_id = ${input.scriptId}::uuid and is_current
    group by provider, prompt_version, parser_version`;

  summary.analysis.scenesAnalysed = analyses.reduce((n, a) => n + Number(a.n), 0);
  summary.analysis.providers = [...new Set(analyses.map((a) => a.provider))].sort();
  summary.analysis.promptVersions = [...new Set(analyses.map((a) => a.prompt_version))].sort();
  summary.analysis.parserVersions = [
    ...new Set(analyses.map((a) => a.parser_version ?? 'unknown')),
  ].sort();
  summary.analysis.fake = summary.analysis.providers.includes('fake');
  summary.analysis.mixedPrompts = summary.analysis.promptVersions.length > 1;
  /*
   * PROVENANCE — informational. See the field comments in summary.ts for why
   * this no longer drives a banner.
   */
  summary.analysis.olderParser = summary.analysis.parserVersions
    .some((v) => v !== PARSER_VERSION);

  /*
   * CONTENT — the fact that actually means re-analyse.
   *
   * `input_hash` is sha256 of the scene body as it was when analysed. Compare
   * it against the body in the CURRENT breakdown, matched on the derived
   * breakdown key, and a mismatch means the model described text that is no
   * longer there.
   *
   * Read as its own query rather than joined into the group-by above: that one
   * aggregates by (provider, prompt, parser) and this needs one row per
   * analysis. Merging them would produce a count per group that nothing wants.
   *
   * An analysis whose key names no scene in the breakdown is NOT counted here.
   * It has not been outdated, it has been ORPHANED — a different state, with a
   * different remedy, and the re-parse preview is where it is reported.
   */
  const perAnalysis = await tx<{ breakdown_key: string; input_hash: string }[]>`
    select breakdown_key, input_hash
    from scene_analyses
    where script_id = ${input.scriptId}::uuid and is_current`;
  const bodyByKey = new Map(scenes.map((s) => [breakdownKeyOf(s), s.body]));
  let changed = 0;
  for (const row of perAnalysis) {
    const body = bodyByKey.get(row.breakdown_key);
    if (body === undefined) continue;
    if (createHash('sha256').update(body).digest('hex') !== row.input_hash) changed += 1;
  }
  summary.analysis.describingChangedScenes = changed;

  return summary;
}
