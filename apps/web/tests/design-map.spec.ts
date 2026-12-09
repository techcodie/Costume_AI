/**
 * HIS DESIGN MAP (the teacher's Scene Research, Design Mapping's first tab): a centre — a character or a scene — and
 * a ray per idea, each with its colour, marker, length, colours, pictures and a note.
 *
 * A centre nobody has mapped shows his starting rays as a draft, filled only from what the production has; the first
 * change saves the whole list (0184). Every claim is checked against the rows, by the ray's id — never by its place
 * on the screen, and never by its words, which are the thing being edited.
 */
import { randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';

import { expect, test, type Page } from '@playwright/test';

import { withSql } from './desk-session';
import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';

interface Cast { vesna: string; drag: string; keys: [string, string] }

/** Two scenes of a parsed script: both on screen in the first, VESNA alone in the second. */
async function seedScript(org: Seeded): Promise<Cast> {
  const fps = [randomBytes(16).toString('hex'), randomBytes(16).toString('hex')] as const;
  return withSql(async (sql) => {
    const [script] = await sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`;
    const ch = async (name: string): Promise<string> => (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name}, ${name}) returning id`)[0]?.id ?? '';
    const vesna = await ch('VESNA');
    const drag = await ch('DRAGUTIN MILOSAVLJEVIC');
    const plan: readonly [string, readonly (readonly [string, string, number])[]][] = [
      ['INT. WAR ROOM - NIGHT', [[vesna, 'VESNA', 6], [drag, 'DRAGUTIN MILOSAVLJEVIC', 3]]],
      ['EXT. HARBOUR - DAY', [[vesna, 'VESNA', 2]]],
    ];
    for (const [i, [slug, cast]] of plan.entries()) {
      const fp = fps[i] ?? '';
      const [scene] = await sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint,
          slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, ${i}, ${1000 * (i + 1)}, ${fp},
          ${`sfp-${fp}`}, 0, ${slug}, ${sql.array(['PLACE'])}, 'VESNA studies the map.', 'slug.intext.v1') returning id`;
      for (const [id, cue, lines] of cast) {
        await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
          values (${org.orgId}::uuid, ${scene?.id ?? ''}::uuid, ${id}::uuid, ${cue}, ${lines > 0}, true, ${lines})`;
      }
    }
    return { vesna, drag, keys: [`p:${fps[0]}`, `p:${fps[1]}`] };
  });
}

interface Row { id: string; idea: string; marker: string; length: number; palette: string[]; note: string; images: { sha256: string }[] }
/** A centre's rays as stored, in their order around the centre. */
const raysOf = (org: Seeded, centre: { character: string } | { scene: string }): Promise<Row[]> => withSql((sql) => ('character' in centre
  ? sql<Row[]>`select id::text, idea, marker, length, palette, note, images from design_map_rays
      where project_id = ${org.projectId}::uuid and centre_kind = 'character' and character_id = ${centre.character}::uuid order by position`
  : sql<Row[]>`select id::text, idea, marker, length, palette, note, images from design_map_rays
      where project_id = ${org.projectId}::uuid and centre_kind = 'scene' and scene_key = ${centre.scene} order by position`));

const open = async (page: Page, scene?: string): Promise<void> => {
  await page.goto(`/scene-research?mod=design&sub=map${scene === undefined ? '' : `&scene=${encodeURIComponent(scene)}`}`);
  await pageReady(page);
  await expect(page.getByTestId('dm-module')).toHaveAttribute('data-sub', 'map');
};
const rayIds = async (page: Page, count: number): Promise<string[]> => {
  await expect(page.getByTestId('dm-ray')).toHaveCount(count);
  return page.getByTestId('dm-ray').evaluateAll((els) => els.map((e) => e.getAttribute('data-ray') ?? ''));
};
const ray = (page: Page, id: string) => page.locator(`[data-testid="dm-ray"][data-ray="${id}"]`);
/** Opens a ray in the editor by clicking its card, as a person does — the middle of a ray's area can be empty space. */
const pick = (page: Page, id: string) => ray(page, id).locator('[data-part="card"]').click();
const pickByIdea = (page: Page, idea: string) => page.getByRole('button', { name: `Edit the idea ${idea}`, exact: true }).locator('[data-part="card"]').click();
/** A ray's id, found by the idea it shows before anything is edited — then used for everything after. */
const idOf = async (page: Page, idea: string): Promise<string> => {
  const r = page.getByRole('button', { name: `Edit the idea ${idea}`, exact: true });
  await expect(r).toHaveCount(1);
  return (await r.getAttribute('data-ray')) ?? '';
};

test('a character\'s map: his starting rays as a draft, saved whole on the first change, the same rays by id after a reload', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('dm-map-character');
  await useSession(context, org);
  const cast = await seedScript(org);
  await open(page);
  await page.locator(`[data-testid="dm-map-characters"] button[data-character="${cast.vesna}"]`).click();
  await expect(page.getByTestId('dm-map')).toHaveAttribute('data-centre', `c:${cast.vesna}`);
  await expect(page.getByTestId('dm-map-centre')).toHaveText('VESNA');

  // His five starting rays, a draft. Her costume has no fabric set, so the ray says so rather than invent a cloth.
  await expect(page.getByTestId('dm-map-draft')).toBeVisible();
  const draft = await rayIds(page, 5);
  expect(await raysOf(org, { character: cast.vesna })).toEqual([]);
  await pickByIdea(page, 'Fabric and texture');
  await expect(page.getByTestId('dm-map-note')).toHaveValue('No fabric is set on the costumes yet.');

  // Rename the silhouette ray. More than one character typed, so a field that loses focus after one keystroke fails.
  const sil = await idOf(page, 'Silhouette');
  await pick(page, sil);
  await expect(page.getByTestId('dm-map-editor')).toHaveAttribute('data-ray', sil);
  await page.getByTestId('dm-map-idea').fill('');
  await expect(page.getByTestId('dm-map-blank')).toBeVisible();
  await page.getByTestId('dm-map-idea').pressSequentially('Long coat, narrow shoulders');
  await expect(page.getByTestId('dm-map-idea')).toHaveValue('Long coat, narrow shoulders');
  await page.getByTestId('dm-map-note').click();
  // The whole draft is saved by that one change, the same five rays in the same order.
  await expect.poll(async () => (await raysOf(org, { character: cast.vesna })).map((r) => [r.id, r.idea]))
    .toEqual(draft.map((id, i) => [id, id === sil ? 'Long coat, narrow shoulders' : ['Colour story', 'Silhouette', 'Fabric and texture', 'Planted detail', 'Era and reference'][i]]));
  await expect(page.getByTestId('dm-map-draft')).toHaveCount(0);

  // A new idea: added at the end, selected, and its marker, length, a colour and a note kept.
  await page.getByTestId('dm-map-add').getByRole('button', { name: '+ Motif' }).click();
  const ids = await rayIds(page, 6);
  const added = ids.filter((id) => !draft.includes(id));
  expect(added).toHaveLength(1);
  const motif = added[0] ?? '';
  // Added at the end of the order around the centre.
  expect(ids).toEqual([...draft, motif]);
  await expect(page.getByTestId('dm-map-editor')).toHaveAttribute('data-ray', motif);
  await page.getByTestId('dm-map-marker').selectOption('star');
  await page.getByTestId('dm-map-editor').getByRole('button', { name: '3', exact: true }).click();
  await page.getByTestId('dm-map-editor').getByRole('button', { name: '+ Colour' }).click();
  await page.getByTestId('dm-map-note').click();
  await page.getByTestId('dm-map-note').pressSequentially('A brass button, lost in the second act');
  await page.getByTestId('dm-map-idea').click();
  await expect.poll(async () => (await raysOf(org, { character: cast.vesna })).find((r) => r.id === motif))
    .toEqual({ id: motif, idea: 'Motif', marker: 'star', length: 3, palette: ['#b9822a'], note: 'A brass button, lost in the second act', images: [] });

  // After a reload: the same six rays, by id, and the map is no longer a draft.
  await open(page);
  await page.locator(`[data-testid="dm-map-characters"] button[data-character="${cast.vesna}"]`).click();
  expect(await rayIds(page, 6)).toEqual(ids);
  await expect(page.getByTestId('dm-map-draft')).toHaveCount(0);
  await pick(page, motif);
  await expect(page.getByTestId('dm-map-note')).toHaveValue('A brass button, lost in the second act');

  // Deleting is that ray gone and the rest kept; resetting clears the centre, and the draft comes back.
  await page.getByTestId('dm-map-delete').click();
  await expect.poll(async () => (await raysOf(org, { character: cast.vesna })).map((r) => r.id)).toEqual(draft);
  await page.getByTestId('dm-map-reset').click();
  await expect.poll(async () => raysOf(org, { character: cast.vesna })).toEqual([]);
  await expect(page.getByTestId('dm-map-draft')).toBeVisible();
  // The other character's map was never touched.
  expect(await raysOf(org, { character: cast.drag })).toEqual([]);
});

test('a scene\'s map: drafted from the scene sheet, kept under the scene\'s key, apart from the characters\' maps', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('dm-map-scene');
  await useSession(context, org);
  const cast = await seedScript(org);
  const [war, harbour] = cast.keys;
  const r = await page.request.put(`/api/scene-research/scenes/${encodeURIComponent(war)}`, { data: { emotion: 'grief', light: 'one lamp' } });
  expect(r.status(), await r.text()).toBe(200);
  await open(page, war);
  await page.getByTestId('dm-map-current').click();
  await expect(page.getByTestId('dm-map')).toHaveAttribute('data-centre', `s:${war}`);
  await expect(page.getByTestId('dm-map-draft')).toBeVisible();
  const draft = await rayIds(page, 4);
  await expect(page.getByRole('button', { name: /^Edit the idea Mood: grief$/i })).toHaveCount(1);
  await pickByIdea(page, 'Light');
  await expect(page.getByTestId('dm-map-note')).toHaveValue('one lamp. In low light separate by value, not hue.');

  await page.getByTestId('dm-map-add').getByRole('button', { name: '+ Blank idea' }).click();
  const ids = await rayIds(page, 5);
  expect(ids.slice(0, 4)).toEqual(draft);
  await expect.poll(async () => (await raysOf(org, { scene: war })).map((x) => x.id)).toEqual(ids);
  // Nothing went to the other scene or to a character.
  expect(await raysOf(org, { scene: harbour })).toEqual([]);
  expect(await raysOf(org, { character: cast.vesna })).toEqual([]);

  // The other scene, picked from the list, is its own draft.
  await page.getByTestId('dm-map-scene').selectOption(harbour);
  await expect(page.getByTestId('dm-map')).toHaveAttribute('data-centre', `s:${harbour}`);
  await expect(page.getByTestId('dm-map-draft')).toBeVisible();
  await pickByIdea(page, 'Mood');
  await expect(page.getByTestId('dm-map-note')).toHaveValue('No emotion is set on the scene sheet yet.');
});

/** A 6x6 PNG of one colour, generated here rather than committed. */
function png(rgb: readonly [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    let c = 0xffffffff;
    for (const byte of body) { c ^= byte; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(6, 0); header.writeUInt32BE(6, 4); header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + 6 * 3);
  for (let x = 0; x < 6; x += 1) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 6 }, () => row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('a reference picture: uploaded, kept on its ray, drawn from storage, and removed', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('dm-map-picture');
  await useSession(context, org);
  const cast = await seedScript(org);
  await open(page);
  await page.locator(`[data-testid="dm-map-characters"] button[data-character="${cast.drag}"]`).click();
  const draft = await rayIds(page, 5);
  expect(draft).toHaveLength(5);
  const era = await idOf(page, 'Era and reference');
  await pick(page, era);
  await page.getByTestId('dm-map-picture').setInputFiles({ name: 'reference.png', mimeType: 'image/png', buffer: png([120, 30, 30]) });
  const img = page.getByTestId('dm-map-pictures').locator('img');
  await expect(img).toHaveCount(1);
  await expect.poll(async () => (await raysOf(org, { character: cast.drag })).find((x) => x.id === era)?.images.length).toBe(1);
  const [stored] = (await raysOf(org, { character: cast.drag })).find((x) => x.id === era)?.images ?? [];
  expect(stored?.sha256).toMatch(/^[0-9a-f]{64}$/);
  // The picture is served from storage, as the type it was kept as.
  const got = await page.request.get(`/api/design-map-image/${stored?.sha256 ?? ''}`);
  expect(got.status()).toBe(200);
  expect(got.headers()['content-type']).toBe('image/png');
  await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(6);
  // And on the ray's card in the map.
  await expect(ray(page, era).locator('image')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove reference 1' }).click();
  await expect.poll(async () => (await raysOf(org, { character: cast.drag })).find((x) => x.id === era)?.images).toEqual([]);
});

test('the draft the page opens on is the draft that is saved: the ids shown are the ids stored', async ({ page, context }) => {
  // Drawn on the server, a draft carried the server's minted ids in the page while the browser saved under its own.
  test.setTimeout(90_000);
  const org = await seedOrg('dm-map-first-paint');
  await useSession(context, org);
  await seedScript(org);
  await open(page);
  const map = page.getByTestId('dm-map');
  await expect(map).toHaveAttribute('data-ready', 'true');
  const centre = (await map.getAttribute('data-centre')) ?? '';
  expect(centre).toMatch(/^c:[0-9a-f-]{36}$/);
  const shown = await rayIds(page, 5);
  // No click on a centre: the one the page opened with, unchanged since its first drawing.
  await page.getByTestId('dm-map-add').getByRole('button', { name: '+ Motif' }).click();
  const after = await rayIds(page, 6);
  expect(after.slice(0, 5)).toEqual(shown);
  await expect.poll(async () => (await raysOf(org, { character: centre.slice(2) })).map((r) => r.id)).toEqual(after);
});
