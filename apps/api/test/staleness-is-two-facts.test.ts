/**
 * A PARSER VERSION MOVING IS NOT A REASON TO RE-ANALYSE. CHANGED TEXT IS.
 *
 * `staleParser` was one flag over two unrelated facts, and the one it actually
 * measured — provenance — was the one driving the banner:
 *
 *   the scene this analysis describes has CHANGED   content, exact
 *   an older PARSER produced it                     provenance, incidental
 *
 * The measurement that exposed it: 0.4.0 -> 0.5.0 changed the eighths
 * denominator and moved no boundary at all. The re-parse preview matched 84/84
 * and 112/112 by fingerprint — `sha256(slug + body)` — and every analysis on
 * both scripts flagged stale. Acting on that would have meant re-paying for
 * 196 scenes to receive identical text.
 *
 * ── WHAT THIS FILE HAS TO PROVE, AND WHY BOTH HALVES ARE NEEDED ──
 *
 * Asserting only that a version bump no longer alarms would be satisfied by
 * deleting the warning. Asserting only that changed text alarms would be
 * satisfied by the old flag on a run where both happened to be true.
 *
 * So the two are driven APART: one case where the parser moved and the text did
 * not, one where the text moved and the parser did not. A single flag cannot
 * pass both.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import postgres from 'postgres';

import { initialOrderKeys, migrate, ORG_SETTING, resetSchema } from '@costume/db';

import { APP_URL, OWNER_URL } from './db-url.js';
import { PARSER_VERSION } from '@costume/screenplay-parser';

const ORG = 'faceface-face-4ace-8ace-faceface1234';
const EMAIL = 'staleness@test';

let owner: postgres.Sql;
let scriptId = '';
let projectId = '';

/** Two scenes, so a case can move one and leave the other alone. */
const SCENES = [
  { slug: 'INT. WAR ROOM - NIGHT', body: 'VESNA studies the map.' },
  { slug: 'EXT. PIER - DAY', body: 'DRAGUTIN MILOSAVLJEVIC waits in the rain.' },
];

const hash = (s: string): string => createHash('sha256').update(s).digest('hex');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Staleness Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${user?.id ?? ''}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Staleness') returning id`;
  projectId = project?.id ?? '';
  const [script] = await owner<{ id: string }[]>`
    insert into scripts (
      org_id, project_id, filename, sha256, storage_key,
      source_format, parser_version, status
    )
    values (
      ${ORG}, ${projectId}::uuid, 'SCRIPT-A.pdf', ${hash('bytes')}, 'k',
      'pdf', ${PARSER_VERSION}, 'ready'
    )
    returning id`;
  scriptId = script?.id ?? '';
});

afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

/**
 * Seed scenes and one analysis per scene, with control over what each analysis
 * recorded — the parser version it was made under, and the body it hashed.
 */
async function seed(options: {
  analysisParserVersion: string;
  /** Per scene: the text the analysis was made from. Differs => content moved. */
  analysedBodies: string[];
}): Promise<void> {
  await owner`delete from scene_analyses where script_id = ${scriptId}::uuid`;
  await owner`delete from scenes where script_id = ${scriptId}::uuid`;

  const orderKeys = initialOrderKeys(SCENES.length);
  for (const [i, scene] of SCENES.entries()) {
    const fingerprint = hash(`${scene.slug} ${scene.body}`).slice(0, 32);
    await owner`
      insert into scenes (
        org_id, project_id, script_id, scene_index, fingerprint, slug_fingerprint, slug_occurrence,
        slug, int_ext, location_parts, time_of_day, page_start, page_end, eighths,
        eighths_source, omitted, body, boundary_rule_id, order_key
      ) values (
        ${ORG}, ${projectId}::uuid, ${scriptId}::uuid, ${i}, ${fingerprint}, ${fingerprint}, 0,
        ${scene.slug}, 'INT', ${owner.array(['WAR ROOM'])}, 'NIGHT', 1, 1, 8,
        'measured', false, ${scene.body}, 'slug.intext.v1', ${orderKeys[i] ?? '1'}
      )`;
    await owner`
      insert into scene_analyses (
        org_id, script_id, breakdown_key, provider, model, prompt_version,
        parser_version, input_hash, costume_brief, is_current, status
      ) values (
        ${ORG}, ${scriptId}::uuid, ${`p:${fingerprint}`},
        'fake', 'fake-1', 'v6', ${options.analysisParserVersion},
        ${hash(options.analysedBodies[i] ?? scene.body)}, 'a coat', true, 'ok'
      )`;
  }
}

/** The summary's analysis block, computed the way the route computes it. */
async function analysisBlock(): Promise<{
  describingChangedScenes: number; olderParser: boolean; scenesAnalysed: number;
}> {
  const { summaryFor } = await import('../src/summary/service.js');
  const app = postgres(APP_URL, { max: 1, onnotice: () => {} });
  try {
    return await app.begin(async (tx) => {
      // ORG_SETTING, not a guessed name. app.current_org() RAISES rather
      // than returning null, so a wrong key fails loudly — as it just did.
      await tx`select set_config(${ORG_SETTING}, ${ORG}, true)`;
      const summary = await summaryFor(tx as never, { scriptId, projectId });
      if (summary === null) throw new Error('no summary');
      return {
        describingChangedScenes: summary.analysis.describingChangedScenes,
        olderParser: summary.analysis.olderParser,
        scenesAnalysed: summary.analysis.scenesAnalysed,
      };
    });
  } finally {
    await app.end({ timeout: 5 });
  }
}

describe('staleness is two facts', () => {
  it('an older parser with UNCHANGED text does not alarm', async () => {
    /*
     * The measured case, exactly: the parser moved, every scene's text is
     * byte-identical to what was analysed. Provenance is true; content is
     * clean; nothing needs re-running and nothing should say it does.
     */
    await seed({
      analysisParserVersion: '0.4.0',
      analysedBodies: SCENES.map((s) => s.body),
    });
    const a = await analysisBlock();

    expect(a.scenesAnalysed, 'both analyses must be current, or nothing is measured').toBe(2);
    expect(a.olderParser, 'the parser really did move — provenance is TRUE').toBe(true);
    expect(
      a.describingChangedScenes,
      'and not one scene\'s text changed, so the alarm must be silent',
    ).toBe(0);
  });

  it('CHANGED text alarms even when the parser did not move', async () => {
    /*
     * The other half, and the one that proves this is not just the warning
     * deleted. Same parser version as the one running; the first scene was
     * analysed from different text.
     */
    await seed({
      analysisParserVersion: PARSER_VERSION,
      analysedBodies: ['VESNA studies a completely different map.', SCENES[1]?.body ?? ''],
    });
    const a = await analysisBlock();

    expect(a.olderParser, 'the parser did NOT move here').toBe(false);
    expect(
      a.describingChangedScenes,
      'exactly the one scene whose text moved, not both and not zero',
    ).toBe(1);
  });

  it('counts every changed scene, not just whether any changed', async () => {
    // A boolean would have been enough to fire a banner and useless for saying
    // what it costs to fix. The number is what makes "re-analyse 3 of 84" a
    // sentence somebody can act on.
    await seed({
      analysisParserVersion: PARSER_VERSION,
      analysedBodies: ['different one', 'different two'],
    });
    expect((await analysisBlock()).describingChangedScenes).toBe(2);
  });

  it('an analysis whose key names no scene is NOT counted as changed', async () => {
    /*
     * ORPHANED is a third state and it has a different remedy. An analysis
     * that lost its scene entirely has not been outdated by an edit — it is
     * unreachable, which the re-parse preview reports as
     * `analysesLosingTheirScene`. Folding it in here would inflate the
     * re-analyse cost with rows re-analysing cannot fix.
     */
    await seed({
      analysisParserVersion: PARSER_VERSION,
      analysedBodies: SCENES.map((s) => s.body),
    });
    await owner`
      update scene_analyses set breakdown_key = 'p:0000000000000000000000000000dead'
      where script_id = ${scriptId}::uuid
        and breakdown_key = ${`p:${hash(`${SCENES[0]?.slug} ${SCENES[0]?.body}`).slice(0, 32)}`}`;

    const a = await analysisBlock();
    expect(a.scenesAnalysed, 'the orphan is still a current analysis row').toBe(2);
    expect(a.describingChangedScenes, 'but it is orphaned, not outdated').toBe(0);
  });
});
