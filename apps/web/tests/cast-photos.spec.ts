/**
 * CAST PHOTOS IN ONE GO, AND A PRODUCTION'S POSTER.
 *
 * The rules first, without a browser: the zip reader against zips built here
 * byte by byte (stored and deflated entries, macOS's bookkeeping, a damaged
 * entry, a locked one), and the matcher's exact-or-nothing rule. Then the
 * screens, against a fresh studio: each photo saved is read back from
 * `character_profiles`, each poster from `projects` — never only from the
 * screen. Every image is built in memory; nothing is read from disk.
 */
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';

import { expect, test } from '@playwright/test';

import { matchCastPhotos, nameFromPath, productionNamed, sniffImageType, type CastFile } from '../lib/cast-photos';
import { readZip } from '../lib/zip-read';
import { cutOffAtRight } from './cut-off';
import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

/* ── a zip, written here from the format, with a CRC worked out bit by bit (not the reader's table) ── */

function crc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipItem { name: string; bytes: Uint8Array; deflate?: boolean; badCrc?: boolean; locked?: boolean }
function zip(items: ZipItem[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const it of items) {
    const name = Buffer.from(it.name, 'utf8');
    const data = it.deflate === true ? deflateRawSync(it.bytes) : Buffer.from(it.bytes);
    const sum = it.badCrc === true ? (crc(it.bytes) ^ 1) >>> 0 : crc(it.bytes);
    const flags = (it.locked === true ? 1 : 0) | 0x800;
    const method = it.deflate === true ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(sum, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(it.bytes.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(flags, 8); central.writeUInt16LE(method, 10);
    central.writeUInt32LE(sum, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(it.bytes.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(items.length, 8); end.writeUInt16LE(items.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const shaOf = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const RED = png(12, 16, [0xa3, 0x3a, 0x52]);
const BLUE = png(12, 16, [0x2f, 0x4f, 0x6a]);

test('the zip reader: stored and deflated entries come out byte for byte; bookkeeping is dropped, damage and locks are named', async () => {
  const big = new Uint8Array(5000).map((_, i) => (i * 7) % 251);
  const read = await readZip(zip([
    { name: 'The Long Winter/ALEXEI.png', bytes: RED },
    { name: 'The Long Winter/MARIA.png', bytes: BLUE, deflate: true },
    { name: 'The Long Winter/notes.bin', bytes: big, deflate: true },
    { name: '__MACOSX/The Long Winter/._ALEXEI.png', bytes: RED },
    { name: 'The Long Winter/.DS_Store', bytes: RED },
    { name: 'The Long Winter/', bytes: new Uint8Array(0) },
    { name: 'The Long Winter/BROKEN.png', bytes: RED, deflate: true, badCrc: true },
    { name: 'The Long Winter/LOCKED.png', bytes: RED, locked: true },
  ]));
  if ('error' in read) throw new Error(`the zip was refused: ${read.error}`);
  expect(read.entries.map((e) => e.name)).toEqual(['The Long Winter/ALEXEI.png', 'The Long Winter/MARIA.png', 'The Long Winter/notes.bin']);
  expect(Buffer.from(read.entries[0]?.bytes ?? []).equals(RED)).toBe(true);
  expect(Buffer.from(read.entries[1]?.bytes ?? []).equals(BLUE)).toBe(true);
  expect(Buffer.from(read.entries[2]?.bytes ?? []).equals(Buffer.from(big))).toBe(true);
  expect(read.skipped).toEqual([
    { name: 'The Long Winter/BROKEN.png', reason: 'is damaged' },
    { name: 'The Long Winter/LOCKED.png', reason: 'is password-protected' },
  ]);
  // Not a zip at all, and a zip whose entries would inflate past the limit.
  expect(await readZip(RED)).toEqual({ error: 'This is not a .zip file, or it is damaged.' });
  const capped = await readZip(zip([{ name: 'A.png', bytes: big, deflate: true }]), { entries: 10, entryBytes: 1000, totalBytes: 10_000 });
  expect(capped).toMatchObject({ entries: [], skipped: [{ name: 'A.png', reason: expect.stringMatching(/^is larger than /) }] });
});

test('the matcher: exact names only, by character then by actor; ties and doubles name nobody', () => {
  const f = (id: string, path: string, type: string | null = 'image/png', size = 100): CastFile => ({ id, path, size, type });
  const cast = [
    { id: 'c-alexei', name: 'ALEXEI', normalized: 'ALEXEI', actors: ['Rohan Mehta'], hasPhoto: false },
    { id: 'c-maria', name: 'MARIA', normalized: 'MARIA', actors: ['Anika Rao'], hasPhoto: true },
    { id: 'c-drag', name: 'DRAGUTIN MILOSAVLJEVIC', normalized: 'DRAGUTIN MILOSAVLJEVIC', actors: ['Anika Rao'], hasPhoto: false },
    { id: 'c-vesna', name: 'VESNA', normalized: 'VESNA', actors: [], hasPhoto: false },
  ];
  const rows = matchCastPhotos([
    f('1', 'Cold%20Meridian/alexei.PNG'),
    f('2', 'MARIA.jpg', 'image/jpeg'),
    f('3', 'dragutin_milosavljevic.webp', 'image/webp'),
    f('4', 'Rohan Mehta.png'),
    f('5', 'Anika Rao.png'),
    f('6', 'VESNA.png'),
    f('7', 'vesna.jpeg', 'image/jpeg'),
    f('8', 'KAT.png'),
    f('9', 'ALEXE.png'),
    f('10', 'notes.txt', null),
    f('11', 'SERGEI.png', 'image/png', 26 * 1024 * 1024),
  ], cast);
  const by = new Map(rows.map((r) => [r.file.id, r]));
  // Rohan Mehta plays ALEXEI, so file 4 also claims ALEXEI — and two claims on one character name neither.
  expect(by.get('1')).toMatchObject({ state: 'duplicate', characterId: 'c-alexei' });
  expect(by.get('4')).toMatchObject({ state: 'duplicate', characterId: 'c-alexei' });
  expect(by.get('2')).toMatchObject({ state: 'match', characterId: 'c-maria', by: 'name', replaces: true });
  expect(by.get('3')).toMatchObject({ state: 'match', characterId: 'c-drag', by: 'name', replaces: false });
  expect(by.get('5')).toMatchObject({ state: 'ambiguous', read: 'ANIKA RAO' });
  expect(by.get('6')).toMatchObject({ state: 'duplicate', characterId: 'c-vesna' });
  expect(by.get('7')).toMatchObject({ state: 'duplicate', characterId: 'c-vesna' });
  expect(by.get('8')).toMatchObject({ state: 'unmatched', read: 'KAT' });
  // A near miss is a miss.
  expect(by.get('9')).toMatchObject({ state: 'unmatched', read: 'ALEXE' });
  expect(by.get('10')).toMatchObject({ state: 'not-image' });
  expect(by.get('11')).toMatchObject({ state: 'too-large' });
  // Without the second claim, the actor's name finds the character.
  expect(matchCastPhotos([f('a', 'Rohan Mehta.png')], cast)[0]).toMatchObject({ state: 'match', characterId: 'c-alexei', by: 'actor' });

  expect(nameFromPath('folder/sub/dr._smith.png')).toBe('DR. SMITH');
  const productions: [string, string][] = [['p1', 'The Long Winter'], ['p2', 'Cold Meridian'], ['p3', 'Twin'], ['p4', 'Twin']];
  expect(productionNamed('The%20Long%20Winter.zip', productions)).toBe('p1');
  expect(productionNamed('Cold%20Meridian (1).zip', productions)).toBe('p2');
  expect(productionNamed('cold meridian', productions)).toBe('p2');
  expect(productionNamed('Twin.zip', productions)).toBeNull();
  expect(productionNamed('Headshots.zip', productions)).toBeNull();
  expect(sniffImageType(RED.subarray(0, 16))).toBe('image/png');
  expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  expect(sniffImageType(new TextEncoder().encode('just some text'))).toBeNull();
});

/* ── the screens ── */

interface Cast { alexei: string; maria: string; petya: string; other: string; otherAlexei: string }
async function seedCast(org: Seeded): Promise<Cast> {
  return withOwner(async (sql) => {
    const ch = async (project: string, name: string): Promise<string> => (await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, canonical_name, normalized, scene_count, speaking_scene_count)
      values (${org.orgId}, ${project}::uuid, ${name}, ${name}, 3, 3) returning id`)[0]?.id ?? '';
    await sql`update projects set title = 'The Long Winter' where id = ${org.projectId}::uuid`;
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Cold Meridian') returning id`;
    const other = p?.id ?? '';
    return { alexei: await ch(org.projectId, 'ALEXEI'), maria: await ch(org.projectId, 'MARIA'), petya: await ch(org.projectId, 'PETYA'), other, otherAlexei: await ch(other, 'ALEXEI') };
  });
}

async function photoSha(id: string): Promise<string | null> {
  return withOwner(async (sql) => (await sql<{ s: string | null }[]>`select photo_sha256 as s from character_profiles where character_id = ${id}::uuid`)[0]?.s ?? null);
}

test('cast photos in one go: a zip and loose photos land on the characters they are named after, and nowhere else', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('cast-photos');
  await useSession(context, org);
  const ids = await seedCast(org);
  await page.goto('/characters');
  await pageReady(page);
  await expect(page.getByTestId('pc-character')).toHaveCount(4);
  await page.getByTestId('pc-cast-photos-open').click();
  const panel = page.getByTestId('pc-cast-photos');
  await expect(panel).toHaveAttribute('data-project', org.projectId);
  await expect(panel.getByTestId('pc-cast-cast')).toHaveText('3 characters · 0 with a photo');

  // Loose photos: one named in lower case, one PNG called .jpg (the bytes decide), one nobody, one not a picture.
  await panel.getByTestId('pc-cast-input').setInputFiles([
    { name: 'alexei.png', mimeType: 'image/png', buffer: RED },
    { name: 'MARIA.jpg', mimeType: 'image/jpeg', buffer: BLUE },
    { name: 'KAT.png', mimeType: 'image/png', buffer: RED },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('ALEXEI: greatcoat, scenes 1-4') },
  ]);
  const row = (file: string) => panel.locator(`[data-testid="pc-cast-row"][data-file="${file}"]`);
  await expect(panel.getByTestId('pc-cast-row')).toHaveCount(4);
  await expect(row('alexei.png')).toHaveAttribute('data-character', ids.alexei);
  await expect(row('MARIA.jpg')).toHaveAttribute('data-character', ids.maria);
  await expect(row('KAT.png')).toHaveAttribute('data-state', 'unmatched');
  await expect(row('KAT.png').getByTestId('pc-cast-status')).toHaveText('No character called KAT in The Long Winter');
  await expect(row('notes.txt')).toHaveAttribute('data-state', 'not-image');
  await expect(panel.getByTestId('pc-cast-summary')).toHaveText('4 files · 2 match a character of The Long Winter · 2 not used');
  await expect(panel.getByTestId('pc-cast-save')).toHaveText('Save 2 photos');
  await panel.getByTestId('pc-cast-save').click();
  await expect(panel.getByTestId('pc-cast-result')).toHaveText('2 photos saved.');
  await expect(row('alexei.png')).toHaveAttribute('data-outcome', 'saved');
  await expect(row('MARIA.jpg')).toHaveAttribute('data-outcome', 'saved');
  await expect(panel.getByTestId('pc-cast-without')).toHaveText('Still without a photo in The Long Winter: PETYA.');

  // Read back from the rows, by identity: the two named, with the bytes they were sent; nobody else.
  expect(await photoSha(ids.alexei)).toBe(shaOf(RED));
  expect(await photoSha(ids.maria)).toBe(shaOf(BLUE));
  expect(await photoSha(ids.petya)).toBeNull();
  expect(await photoSha(ids.otherAlexei)).toBeNull();
  // His 4 December card: the photo is the portrait across the top.
  const card = (id: string) => page.locator(`[data-testid="pc-character"][data-character="${id}"] .pc-pf-i`);
  await expect(card(ids.alexei)).toHaveAttribute('data-photo', 'yes');
  await expect(card(ids.petya)).toHaveAttribute('data-photo', 'no');
  await expect(card(ids.otherAlexei)).toHaveAttribute('data-photo', 'no');

  // A zip named after the other production chooses it; its ALEXEI is that production's, never The Long Winter's.
  await panel.getByTestId('pc-cast-clear').click();
  await panel.getByTestId('pc-cast-input').setInputFiles([{
    name: 'Cold%20Meridian (1).zip', mimeType: 'application/zip',
    buffer: zip([{ name: 'ALEXEI.png', bytes: BLUE, deflate: true }, { name: '__MACOSX/._ALEXEI.png', bytes: RED }]),
  }]);
  await expect(panel).toHaveAttribute('data-project', ids.other);
  await expect(panel.getByTestId('pc-cast-chosen-from')).toHaveText('Chosen from the name “Cold%20Meridian (1).zip”');
  await expect(panel.getByTestId('pc-cast-row')).toHaveCount(1);
  await expect(row('ALEXEI.png')).toHaveAttribute('data-character', ids.otherAlexei);
  await panel.getByTestId('pc-cast-save').click();
  await expect(panel.getByTestId('pc-cast-result')).toHaveText('1 photo saved.');
  expect(await photoSha(ids.otherAlexei)).toBe(shaOf(BLUE));
  expect(await photoSha(ids.alexei)).toBe(shaOf(RED));

  // Back on The Long Winter, a second photo for ALEXEI would replace his: it starts unticked, and nothing is saved unasked.
  await panel.getByTestId('pc-cast-clear').click();
  await panel.getByTestId('pc-cast-production').selectOption(org.projectId);
  await panel.getByTestId('pc-cast-input').setInputFiles([{ name: 'ALEXEI.png', mimeType: 'image/png', buffer: BLUE }]);
  await expect(row('ALEXEI.png').getByTestId('pc-cast-status')).toHaveText('Replaces the photo already there');
  await expect(row('ALEXEI.png').getByTestId('pc-cast-use')).not.toBeChecked();
  await expect(panel.getByTestId('pc-cast-save')).toHaveText('Nothing ticked to save');
  await expect(panel.getByTestId('pc-cast-save')).toBeDisabled();
  expect(await photoSha(ids.alexei)).toBe(shaOf(RED));
});

test('a production’s poster: added on its page, shown on its card, and only on its own', async ({ page, context }) => {
  test.setTimeout(90_000);
  const org = await seedOrg('poster');
  await useSession(context, org);
  const ids = await seedCast(org);
  const POSTER = png(160, 90, [0x15, 0x22, 0x3a]);

  // The production the session is NOT in: its poster is stored under it, without switching to it.
  await page.goto(`/projects/${ids.other}`);
  await pageReady(page);
  await expect(page.getByTestId('pc-poster')).toHaveAttribute('data-has', 'no');
  // His 4 December head: no poster yet, so his plain banded cover, with the title and the production's status on it (its own, Development).
  await expect(page.getByTestId('pc-project-cover')).toHaveAttribute('data-has', 'no');
  await expect(page.getByTestId('pc-project-cover').locator('.pc-ptl')).toHaveText('Cold Meridian');
  await expect(page.getByTestId('pc-cover-status')).toHaveText('Development');
  // And sits inside its chip: his type tag's rule once moved it out, leaving the chip empty.
  await expect.poll(async () => {
    const chip = await page.getByTestId('pc-cover-status').boundingBox();
    const text = await page.getByTestId('pc-cover-status').locator(':scope > span').boundingBox();
    if (chip === null || text === null) return -1;
    return Math.round(Math.min(text.x - chip.x, text.y - chip.y, chip.x + chip.width - text.x - text.width, chip.y + chip.height - text.y - text.height));
  }).toBeGreaterThanOrEqual(0);
  await page.getByTestId('pc-poster-input').setInputFiles({ name: 'cold-meridian.png', mimeType: 'image/png', buffer: POSTER });
  await expect(page.getByTestId('pc-poster-image')).toBeVisible();
  await expect(page.getByTestId('pc-poster')).toHaveAttribute('data-has', 'yes');
  await expect(page.getByTestId('pc-poster-image')).toHaveAttribute('alt', 'Cold Meridian — poster');
  // The poster IS the cover now: the image sits inside it, under the title.
  await expect(page.getByTestId('pc-project-cover')).toHaveAttribute('data-has', 'yes');
  await expect(page.getByTestId('pc-project-cover').getByTestId('pc-poster-image')).toHaveCount(1);
  // At a phone's width the cover and its title fit: nothing scrolls sideways, and nothing is cut off at the right edge.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('pc-project-cover')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => cutOffAtRight(page, 'main#main')).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });
  const covers = await withOwner(async (sql) => sql<{ id: string; sha: string | null; key: string | null }[]>`
    select id, cover_sha256 as sha, cover_storage_key as key from projects where org_id = ${org.orgId}::uuid`);
  const other = covers.find((c) => c.id === ids.other);
  expect(other?.sha).toBe(shaOf(POSTER));
  expect(other?.key).toContain(ids.other);
  expect(covers.find((c) => c.id === org.projectId)?.sha).toBeNull();

  await page.goto('/projects');
  await pageReady(page);
  const projectCard = (id: string) => page.locator(`[data-testid="project-card"][data-project="${id}"]`);
  await expect(projectCard(ids.other).getByTestId('project-card-poster')).toBeVisible();
  await expect(projectCard(org.projectId)).toBeVisible();
  await expect(projectCard(org.projectId).getByTestId('project-card-poster')).toHaveCount(0);

  // The production the session IS in reads his "Active" on its cover.
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  await expect(page.getByTestId('pc-cover-status')).toContainText('Active');
});
