/**
 * ONE UPLOAD'S ANALYSIS IS NEVER ANOTHER UPLOAD'S.
 *
 * A scene's analysis is joined on `p:<fingerprint>`, and a fingerprint is the
 * scene's CONTENT. Every upload is a new draft, so a re-uploaded script shares
 * the fingerprint of every scene that did not change. The parsed-scene read in
 * `scene-dto.ts` matched on the key alone, so a draft nobody had analysed
 * showed the other draft's mood and costume brief as its own — and a
 * "missing" run skipped those scenes as already done.
 *
 * 0011 says why the script is part of the key: "without the script the key is
 * ambiguous across the org and two scripts would silently share a brief". The
 * synthetic-scene read already scoped by script; this pins the parsed one.
 *
 * ── WHAT IS ASSERTED, AND WHY BOTH HALVES ──
 *
 * "The unanalysed draft shows nothing" alone would pass against a read that
 * returns nothing for anybody. So the analysed draft must show ITS brief, and
 * when both are analysed each must show its own — matched on the brief text
 * each script was given, never on which row came back first.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import postgres from 'postgres';

import { initialOrderKeys, migrate, ORG_SETTING, resetSchema } from '@costume/db';

import { APP_URL, OWNER_URL } from './db-url.js';

const ORG = '5c09e5c0-9e5c-4e5c-8e5c-09e5c09e5c09';
const EMAIL = 'analysis-scope@test';

const SCENE = { slug: 'INT. WAR ROOM - NIGHT', body: 'VESNA studies the map.' };
const hash = (s: string): string => createHash('sha256').update(s).digest('hex');
const FINGERPRINT = hash(`${SCENE.slug} ${SCENE.body}`).slice(0, 32);

let owner: postgres.Sql;
let projectId = '';
const drafts = { first: '', second: '' };

async function draft(name: string): Promise<string> {
  const [script] = await owner<{ id: string }[]>`
    insert into scripts (
      org_id, project_id, filename, sha256, storage_key, source_format, parser_version, status
    ) values (
      ${ORG}, ${projectId}::uuid, ${`${name}.pdf`}, ${hash(name)}, ${`k-${name}`}, 'pdf', 'test', 'ready'
    ) returning id`;
  const scriptId = script?.id ?? '';
  const [orderKey] = initialOrderKeys(1);
  await owner`
    insert into scenes (
      org_id, project_id, script_id, scene_index, fingerprint, slug_fingerprint, slug_occurrence,
      slug, int_ext, location_parts, time_of_day, page_start, page_end, eighths,
      eighths_source, omitted, body, boundary_rule_id, order_key
    ) values (
      ${ORG}, ${projectId}::uuid, ${scriptId}::uuid, 0, ${FINGERPRINT}, ${FINGERPRINT}, 0,
      ${SCENE.slug}, 'INT', ${owner.array(['WAR ROOM'])}, 'NIGHT', 1, 1, 8,
      'measured', false, ${SCENE.body}, 'slug.intext.v1', ${orderKey ?? '1'}
    )`;
  return scriptId;
}

async function analyse(scriptId: string, brief: string): Promise<void> {
  await owner`
    insert into scene_analyses (
      org_id, script_id, breakdown_key, provider, model, prompt_version,
      parser_version, input_hash, costume_brief, mood_tag, is_current, status
    ) values (
      ${ORG}, ${scriptId}::uuid, ${`p:${FINGERPRINT}`}, 'fake', 'fake-1', 'v6',
      'test', ${hash(SCENE.body)}, ${brief}, 'tense', true, 'ok'
    )`;
}

/** The scene as the breakdown read returns it, for one draft, under RLS. */
async function sceneOf(scriptId: string): Promise<{ brief: unknown; mood: string | null }> {
  const { loadBreakdown } = await import('../src/scene-dto.js');
  const app = postgres(APP_URL, { max: 1, onnotice: () => {} });
  try {
    return await app.begin(async (tx) => {
      await tx`select set_config(${ORG_SETTING}, ${ORG}, true)`;
      const { scenes } = await loadBreakdown(tx as never, scriptId);
      /* One scene was seeded per draft. Counted first, so the read below is
         never a read over nothing. */
      expect(scenes, `draft ${scriptId} read back the wrong number of scenes`).toHaveLength(1);
      const scene = scenes.find((s) => s.fingerprint === FINGERPRINT);
      if (scene === undefined) throw new Error('the seeded scene did not come back');
      return { brief: scene.metadata?.['costumeBrief'] ?? null, mood: scene.moodTag };
    });
  } finally {
    await app.end({ timeout: 5 });
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Scope Co')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values (${EMAIL}) returning id`;
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${user?.id ?? ''}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'SCRIPT-A') returning id`;
  projectId = project?.id ?? '';

  drafts.first = await draft('SCRIPT-A-draft-1');
  drafts.second = await draft('SCRIPT-A-draft-2');
}, 120_000);

afterAll(async () => {
  await owner?.end({ timeout: 5 });
});

describe("a scene's analysis belongs to its own upload", () => {
  it("a draft nobody analysed shows no analysis, while the analysed draft shows its own", async () => {
    await analyse(drafts.first, 'a coat for the first draft');

    const first = await sceneOf(drafts.first);
    expect(first.brief, 'the analysed draft lost its own brief').toBe('a coat for the first draft');
    expect(first.mood).toBe('tense');

    /* BEFORE THE FIX: the first draft's brief and mood, shown as this one's. */
    const second = await sceneOf(drafts.second);
    expect(second.brief, "another upload's brief was shown as this one's").toBeNull();
    expect(second.mood).toBeNull();
  });

  it('when both are analysed, each shows its own', async () => {
    await analyse(drafts.second, 'a coat for the second draft');

    expect((await sceneOf(drafts.first)).brief).toBe('a coat for the first draft');
    expect((await sceneOf(drafts.second)).brief).toBe('a coat for the second draft');
  });
});
