/**
 * MADE TO MEASURE: PINS ARE REMOVED, ARRANGED AND KEPT IN THAT ORDER, AND A
 * CLIENT IS ADDED FROM THE BOARD (preview36 8441–8485: "+ Add Client",
 * "Pinned references for … — drag to reorder"; 0135).
 *
 * Every pin is addressed by its id (`data-pin`), and the order is read off the
 * list's own `data-order` — the ids in the order shown — with an auto-retrying
 * assertion, so nothing here reads a position. The order is also read back
 * from the database, because "the screen shows it" and "it was kept" are two
 * claims and only one of them survives a reload by somebody else.
 */
import { deflateSync } from 'node:zlib';

import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

/** Three reference images for one actor, oldest first, with no picture (each shows its monogram). */
async function actorWithPins(org: Seeded): Promise<{ performerId: string; front: string; side: string; back: string }> {
  return withSql(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${org.orgId}, 'Mara Quill', ${org.userId}::uuid) returning id`;
    const performerId = p?.id ?? '';
    const pin = async (title: string, minutesAgo: number): Promise<string> => {
      const [row] = await sql<{ id: string }[]>`
        insert into library_items (org_id, library, performer_id, title, created_by, created_at)
        values (${org.orgId}, 'm2m', ${performerId}, ${title}, ${org.userId}::uuid, now() - make_interval(mins => ${minutesAgo}))
        returning id`;
      return row?.id ?? '';
    };
    const front = await pin('Front, relaxed', 30);
    const side = await pin('Side, arms out', 20);
    const back = await pin('Back, standing', 10);
    return { performerId, front, side, back };
  });
}

async function savedOrder(column: 'performer_id' | 'character_id', id: string): Promise<string[] | null> {
  return withSql(async (sql) => {
    const rows = await sql.unsafe<{ pin_ids: string[] }[]>(`select pin_ids from m2m_pin_orders where ${column} = $1`, [id]);
    return rows[0]?.pin_ids ?? null;
  });
}

async function openPerson(page: Page, key: string): Promise<void> {
  await page.goto('/designer/made-to-measure');
  await pageReady(page);
  await page.locator(`[data-testid="m2m-person"][data-person="${key}"]`).click();
}

test('an actor’s pins move by keyboard and by drag, stay in that order, and one is removed', async ({ page, context }) => {
  const org = await seedOrg('m2m-pins');
  await useSession(context, org);
  const { performerId, front, side, back } = await actorWithPins(org);

  await openPerson(page, `performer:${performerId}`);
  await expect(page.getByTestId('references')).toContainText('Pinned references for Mara Quill');
  const pins = page.getByTestId('pins');
  await expect(page.getByTestId('reference')).toHaveCount(3);
  // Nothing arranged yet: newest first, as the board has always read.
  await expect(pins).toHaveAttribute('data-order', [back, side, front].join(' '));

  // FROM THE KEYBOARD: focus "Later" on the first pin and press Enter.
  await page.getByTestId(`pin-later-${back}`).focus();
  await page.keyboard.press('Enter');
  await expect(pins).toHaveAttribute('data-order', [side, back, front].join(' '));
  await expect.poll(() => savedOrder('performer_id', performerId)).toEqual([side, back, front]);

  // BY DRAGGING: the front view, dropped on the side view, takes its place.
  await page.locator(`[data-testid="reference"][data-pin="${front}"]`)
    .dragTo(page.locator(`[data-testid="reference"][data-pin="${side}"]`));
  await expect(pins).toHaveAttribute('data-order', [front, side, back].join(' '));
  await expect.poll(() => savedOrder('performer_id', performerId)).toEqual([front, side, back]);

  // Kept: a fresh load reads the same order from the server.
  await openPerson(page, `performer:${performerId}`);
  await expect(page.getByTestId('pins')).toHaveAttribute('data-order', [front, side, back].join(' '));

  // Removed: the side view is deleted, and the order closes over the gap.
  await page.getByTestId(`pin-remove-${side}`).click();
  await page.getByTestId(`pin-remove-${side}-confirm`).click();
  await expect(page.getByTestId('reference')).toHaveCount(2);
  await expect(page.getByTestId('pins')).toHaveAttribute('data-order', [front, back].join(' '));
  const left = await withSql((sql) => sql<{ id: string }[]>`select id from library_items where performer_id = ${performerId} order by id`);
  expect(left.map((r) => r.id).sort()).toEqual([front, back].sort());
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

test('a character’s pins are its moodboard images: arranged here, never removed here', async ({ page, context }) => {
  const org = await seedOrg('m2m-character');
  await useSession(context, org);
  const characterId = await withSql(async (sql) => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`;
    return c?.id ?? '';
  });
  // Two real images, through Mood board's own upload, so storage holds them.
  await page.goto('/moodboards');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
  await page.getByTestId('moodboards-new-name').fill('Vesna coats');
  await page.getByTestId('moodboards-new-character').selectOption({ label: 'Vesna' });
  await page.getByTestId('moodboards-create-submit').click();
  const board = page.locator('[data-testid="moodboards-board"][data-board-name="Vesna coats"]');
  await expect(board).toHaveCount(1);
  for (const [n, rgb] of [[1, [120, 30, 30]], [2, [30, 30, 120]]] as const) {
    await board.getByTestId('moodboards-file-input').setInputFiles({ name: `coat-${n}.png`, mimeType: 'image/png', buffer: png(rgb) });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(n);
  }
  const images = await withSql((sql) => sql<{ id: string }[]>`
    select i.id from moodboard_images i join moodboards b on b.id = i.moodboard_id
    where b.character_id = ${characterId} order by i.created_at, i.id`);
  expect(images).toHaveLength(2);
  const [first, second] = images.map((r) => r.id);

  await openPerson(page, `character:${characterId}`);
  await expect(page.getByTestId('reference')).toHaveCount(2);
  await expect(page.locator('[data-testid^="pin-remove-"]')).toHaveCount(0);
  const shown = await page.getByTestId('pins').getAttribute('data-order');
  // Whatever the first order is, "Earlier" on the second pin swaps the two.
  const [a, b] = (shown ?? '').split(' ');
  expect([a, b].sort()).toEqual([first, second].sort());
  await page.getByTestId(`pin-earlier-${b ?? 'missing'}`).click();
  await expect(page.getByTestId('pins')).toHaveAttribute('data-order', [b, a].join(' '));
  await expect.poll(() => savedOrder('character_id', characterId)).toEqual([b, a]);
});

test('+ Add client adds a personal client from the board and opens them', async ({ page, context }) => {
  const org = await seedOrg('m2m-add-client');
  await useSession(context, org);
  await page.goto('/designer/made-to-measure');
  // preview36's board: its title and line, and the Clients card that holds the people and + Add client.
  await expect(page.getByTestId('m2m-head').getByRole('heading', { level: 2 })).toHaveText('Made to Measure Board');
  await expect(page.locator('.dstudio-m2m__clients').getByRole('heading', { level: 3 })).toHaveText('Clients');
  await pageReady(page);
  await page.getByTestId('m2m-add-client').click();
  // Typed key by key: a field that loses focus after one character fails here.
  await page.getByTestId('m2m-add-client-name').pressSequentially('Lidia Marsh');
  await expect(page.getByTestId('m2m-add-client-name')).toHaveValue('Lidia Marsh');
  await page.getByTestId('m2m-add-client-save').click();

  await expect.poll(() => withSql(async (sql) => (await sql<{ id: string }[]>`
    select id from personal_clients where org_id = ${org.orgId} and name = 'Lidia Marsh'`).length)).toBe(1);
  const [client] = await withSql((sql) => sql<{ id: string }[]>`select id from personal_clients where org_id = ${org.orgId} and name = 'Lidia Marsh'`);
  const row = page.locator(`[data-testid="m2m-person"][data-person="client:${client?.id ?? 'missing'}"]`);
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('references')).toContainText('Pinned references for Lidia Marsh');
});
