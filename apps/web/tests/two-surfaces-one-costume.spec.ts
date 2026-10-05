/**
 * ══ WHEN TWO SURFACES EDIT ONE COSTUME, THE LOSER IS TOLD ══
 *
 * `PATCH /v1/costumes/:id` replaces `config` wholesale, and TWO surfaces
 * already write it: the Embroidery Studio owns `config.embroidery`, the costume
 * editor owns the colours, fabric, components and accessories. Neither can send
 * its own key alone, so each sends the whole blob from the copy it loaded.
 *
 * Before the version check, the later write simply won. Both returned 200 and
 * the screen showed a costume quietly missing work somebody had done — an
 * ABSENCE, which is the failure shape this repo has been bitten by four times
 * in the scene-key defects and records as the dangerous kind, because nothing
 * errors and nothing on screen says a value went missing.
 *
 * ── WHY THIS IS AN E2E TEST AND NOT ONLY AN API ONE ──
 *
 * `apps/api/test/characters.test.ts` proves the SERVER refuses. It cannot prove
 * the refusal reaches a person. The 409 travels through a Next proxy route, a
 * `fetch`, an exact-match error table and a panel, and at three of those four
 * steps the honest sentence can be replaced by a generic one without anything
 * failing. A refusal nobody sees is the same as a silent loss to the person
 * holding the costume, so the assertion has to be made against the DOM.
 *
 * The second writer here goes through the real HTTP path rather than writing to
 * the database, for the same reason: a SQL update would move `updated_at` and
 * prove nothing about whether the API's own token handling works.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

async function seedCharacter(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into characters (
        org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count
      ) values (
        ${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'VESNA', 4, 4
      ) returning id`;
    return row?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** A design in the shape the API accepts — the studio's key, which the editor
 * must not erase. `sourceSha256` rather than `sourceKey`: the server derives
 * the key, and refuses a request carrying one. */
const DESIGN = {
  sourceSha256: null,
  sourceName: null,
  style: 'satin',
  density: 'medium',
  stitchLength: 'medium',
  thickness: 'standard',
  simplify: 1,
  removeBackground: true,
  threadKeys: [],
  garment: 'tshirt',
  placement: { preset: 'left-chest', x: 0.375, y: 0.335, scale: 0.16, rotation: 0 },
};

test.describe('two surfaces editing one costume', () => {
  test('the editor is told when another surface saved first, and keeps the draft', async ({
    page, context,
  }) => {
    const org = await seedOrg('costume-concurrent');
    await useSession(context, org);
    const characterId = await seedCharacter(org);

    await page.goto(`/characters/${characterId}`);
    await expect(page.getByTestId('costume-editor')).toBeVisible();
    await page.getByTestId('new-costume').click();
    await expect(page.getByTestId('costume-item')).toHaveCount(1);
    await page.getByTestId('costume-name').fill('Parade Coat');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);

    /*
     * WHICH COSTUME, BY IDENTITY. Read it off the API rather than off a row
     * position — the editor renders a list it does not sort, and a test that
     * took the first row would be asserting about whichever one the ordering
     * happened to put there.
     */
    const listed = await page.request.get(`/api/characters/${characterId}/costumes`);
    expect(listed.ok(), 'could not list the costumes').toBe(true);
    const costumes = (await listed.json()).costumes as { id: string; name: string }[];
    expect(costumes, 'the costume that was just saved is not in the list').toHaveLength(1);
    const costumeId = costumes[0]?.id ?? '';
    expect(costumeId).not.toBe('');

    /* ── THE OTHER SURFACE SAVES. This is what the studio does: read the
          costume, add its own key, send everything back with the token. ── */
    const read = await page.request.get(`/api/costumes/${costumeId}`);
    expect(read.ok()).toBe(true);
    const current = await read.json() as { config: Record<string, unknown>; version: string };
    expect(current.version, 'the read returned no version to hand back').toBeTruthy();

    const studio = await page.request.patch(`/api/costumes/${costumeId}`, {
      data: { version: current.version, config: { ...current.config, embroidery: DESIGN } },
    });
    expect(studio.status(), 'the second surface could not save at all').toBe(200);
    expect((await studio.json()).config.embroidery, 'the design did not save').not.toBeNull();

    /* ── Now the editor saves, from the copy it loaded BEFORE that. ── */
    await page.getByTestId('costume-name').fill('Parade Coat, revised');
    await page.getByTestId('fabric-wool').click();
    await expect(page.getByTestId('costume-unsaved')).toBeVisible();
    await page.getByTestId('save-costume').click();

    /*
     * THE REFUSAL IS A REFUSAL. One remedy, one action, and the action is the
     * one that actually works — retrying would send the same stale copy and be
     * refused again, so the sentence says reload instead.
     */
    const panel = page.getByTestId('editor-error');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Somebody else changed this costume');
    await expect(panel).toContainText('Reload');

    /*
     * AND IT IS NOT THE GENERIC SENTENCE. Asserting only the text above would
     * pass if the panel showed both, and the generic one invites exactly the
     * retry that cannot work.
     */
    await expect(panel).not.toContainText('could not save');

    /* The panel promises nothing typed was sent. Both halves of that are
       checked: the draft is still on screen, and the server does not have it. */
    await expect(page.getByTestId('costume-name')).toHaveValue('Parade Coat, revised');
    await expect(page.getByTestId('costume-unsaved')).toBeVisible();

    /* ── WHAT BECAME IMPOSSIBLE: the design is still there. ── */
    const after = await page.request.get(`/api/costumes/${costumeId}`);
    const saved = await after.json() as {
      config: { embroidery: unknown; fabric: { material: string | null } };
      name: string;
    };
    expect(saved.config.embroidery, 'the editor erased the other surface’s design').not.toBeNull();
    expect(saved.name, 'the refused write landed anyway').toBe('Parade Coat');
    expect(saved.config.fabric.material, 'the refused config landed anyway').toBeNull();
  });

  test('reloading clears the refusal and the next save goes through', async ({ page, context }) => {
    const org = await seedOrg('costume-concurrent-recover');
    await useSession(context, org);
    const characterId = await seedCharacter(org);

    await page.goto(`/characters/${characterId}`);
    await expect(page.getByTestId('costume-editor')).toBeVisible();
    await page.getByTestId('new-costume').click();
    await page.getByTestId('costume-name').fill('Greatcoat');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);

    const listed = await page.request.get(`/api/characters/${characterId}/costumes`);
    const costumes = (await listed.json()).costumes as { id: string }[];
    expect(costumes).toHaveLength(1);
    const costumeId = costumes[0]?.id ?? '';

    const read = await page.request.get(`/api/costumes/${costumeId}`);
    const current = await read.json() as { config: Record<string, unknown>; version: string };
    const studio = await page.request.patch(`/api/costumes/${costumeId}`, {
      data: { version: current.version, config: { ...current.config, embroidery: DESIGN } },
    });
    expect(studio.status()).toBe(200);

    await page.getByTestId('costume-name').fill('Greatcoat, revised');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('editor-error')).toContainText('Somebody else changed this');

    /*
     * THE REMEDY HAS TO WORK, or the sentence is advice that wastes somebody's
     * time. After a reload the editor holds the current token, so the same
     * edit saves — and the other surface's design survives it, which is the
     * whole point of refusing rather than winning.
     */
    await page.reload();
    await expect(page.getByTestId('costume-editor')).toBeVisible();
    await expect(page.getByTestId('editor-error')).toHaveCount(0);

    await page.getByTestId('costume-name').fill('Greatcoat, revised');
    await page.getByTestId('save-costume').click();
    await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);
    await expect(page.getByTestId('editor-error')).toHaveCount(0);

    const after = await page.request.get(`/api/costumes/${costumeId}`);
    const saved = await after.json() as { name: string; config: { embroidery: unknown } };
    expect(saved.name).toBe('Greatcoat, revised');
    expect(saved.config.embroidery, 'the accepted write erased the design').not.toBeNull();
  });
});
