/**
 * Shared set-up for the moodboard studio specs: in-memory PNGs, a board
 * seeded directly (creating one is moodboards.spec.ts's subject, not these),
 * a real upload through the board's own file input, and reads of what the
 * API stored — assertions are made on stored data, never on pixels alone.
 */
import { deflateSync } from 'node:zlib';
import postgres from 'postgres';
import { expect, type Locator, type Page } from '@playwright/test';

import { OWNER_URL, signToken, type Seeded } from './fixtures';
import type { Moodboard, MoodboardListResponse } from '../lib/api';

const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A solid 8-bit RGB PNG, `w`×`h`. */
export function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function withOwner<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** A character board, seeded directly. */
export async function seedBoard(org: Seeded, name: string): Promise<string> {
  return withOwner(async (sql) => {
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, ${`C${name.toUpperCase()}`}, ${`Character for ${name}`}) returning id`;
    const [board] = await sql<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${org.projectId}, 'character', ${character?.id ?? ''}::uuid, ${name}, ${org.userId}::uuid)
      returning id`;
    return board?.id ?? '';
  });
}

export async function openMoodboards(page: Page): Promise<void> {
  await page.goto('/moodboards');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
}

export function boardByName(page: Page, name: string): Locator {
  return page.locator(`[data-testid="moodboards-board"][data-board-name="${name}"]`);
}

/** Upload through the board's own file input; resolves to the new image id. */
export async function uploadTo(page: Page, boardName: string, bytes: Buffer): Promise<string> {
  const board = boardByName(page, boardName);
  const before = await boardsNow(page);
  const known = new Set(before.flatMap((b) => b.images.map((i) => i.id)));
  const count = before.find((b) => b.name === boardName)?.images.length ?? 0;
  await board.getByTestId('moodboards-file-input').setInputFiles({ name: 'ref.png', mimeType: 'image/png', buffer: bytes });
  await expect.poll(async () => (await boardsNow(page)).find((b) => b.name === boardName)?.images.length ?? -1).toBe(count + 1);
  const after = await boardsNow(page);
  const created = after.find((b) => b.name === boardName)?.images.find((i) => !known.has(i.id));
  if (created === undefined) throw new Error('the upload did not produce a new image');
  return created.id;
}

/** What the API has stored right now. */
export async function boardsNow(page: Page): Promise<Moodboard[]> {
  const response = await page.request.get('/api/moodboards');
  expect(response.ok(), `GET /api/moodboards ${response.status()}`).toBe(true);
  return (await response.json() as MoodboardListResponse).moodboards;
}

export async function pinsOf(page: Page, imageId: string): Promise<{ id: string; label: string; comment: string; x: number; y: number; type: string }[]> {
  const boards = await boardsNow(page);
  const image = boards.flatMap((b) => b.images).find((i) => i.id === imageId);
  return image?.annotations ?? [];
}

export async function openStudio(page: Page, imageId: string): Promise<Locator> {
  await page.goto(`/moodboards?studio=${imageId}`);
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
  const studio = page.getByTestId('studio');
  await expect(studio).toBeVisible();
  await expect(studio.getByTestId('studio-image').first()).toBeVisible();
  await expect(studio.getByTestId('studio-frame').first()).toHaveAttribute('data-ready', 'true');
  return studio;
}

/**
 * Place a pin with a tool by clicking at (fx, fy) of the IMAGE's own box in
 * the view showing `imageId`, then save it with Part and Change.
 */
export async function placePin(
  page: Page, imageId: string, tool: string, fx: number, fy: number, part: string, change: string,
): Promise<void> {
  const studio = page.getByTestId('studio');
  await studio.getByTestId(`studio-tool-${tool}`).click();
  await expect(studio.getByTestId('studio-placing-hint')).toContainText('Esc to cancel');
  const view = studio.locator(`[data-testid="studio-view"][data-image-id="${imageId}"]`);
  // The frame takes the picture's shape once it has loaded; measure after that.
  await expect(view.getByTestId('studio-frame')).toHaveAttribute('data-ready', 'true');
  const img = view.getByTestId('studio-image');
  const box = await img.boundingBox();
  if (box === null) throw new Error('the image has no box');
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  const editor = studio.getByTestId('studio-pin-editor');
  await expect(editor).toHaveAttribute('data-mode', 'draft');
  await editor.getByTestId('studio-pin-part').fill(part);
  await editor.getByTestId('studio-pin-change').fill(change);
  await editor.getByTestId('studio-pin-save').click();
  await expect(editor).toHaveCount(0);
}

/** Another person in the same org, with their own token, seeded directly. */
export async function addMember(org: Seeded, role: 'owner' | 'admin' | 'designer' | 'viewer', displayName: string): Promise<Seeded> {
  return withOwner(async (sql) => {
    const [user] = await sql<{ id: string }[]>`
      insert into users (email, display_name)
      values (${`${displayName.toLowerCase().replace(/\W+/g, '.')}-${org.orgId}@e2e.test`}, ${displayName}) returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${user?.id ?? ''}, ${role})`;
    return { ...org, userId: user?.id ?? '', token: signToken(user?.id ?? '') };
  });
}

export async function setDisplayName(org: Seeded, displayName: string): Promise<void> {
  await withOwner(async (sql) => { await sql`update users set display_name = ${displayName} where id = ${org.userId}::uuid`; });
}
