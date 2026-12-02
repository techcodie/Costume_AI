/**
 * ══ THE COSTUME SHEET IS THE HUB OF THE WORKFLOW ══
 *
 * A production sheet that only reports is half a tool: a supervisor reading
 * "no measurements yet" wants to go and take them, for THIS character, and
 * come back. The sheet's workflow block says, for each step, what is stored
 * — nothing subjective, only what the store holds — and links to the surface
 * that makes it, with the character, costume or specification already
 * chosen there. A link that forgets who it was about is a link to a list.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

test.use({ viewport: { width: 1400, height: 1200 } });

const NOWHERE = '00000000-0000-4000-8000-000000000000';
const sheet = (c: string, co: string): string => `/characters/${c}/costumes/${co}/sheet`;

const REFERENCE_SVG = Buffer.from([
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="600" viewBox="0 0 300 600">',
  '<rect width="300" height="600" fill="#efe9e1"/>',
  '<rect x="125" y="30" width="50" height="62" rx="22" fill="#9a8f86"/>',
  '<rect x="92" y="100" width="116" height="210" rx="10" fill="#9a8f86"/>',
  '</svg>',
].join(''));

async function seedCharacter(org: Seeded, normalized: string, name: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters
        (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${normalized}, ${name}, 1, 1)
      returning id`;
    return c?.id ?? '';
  } finally { await sql.end({ timeout: 5 }); }
}

async function createCostume(page: Page, characterId: string, name: string): Promise<string> {
  await page.goto(`/characters/${characterId}`);
  const id = await page.evaluate(async (args) => {
    const r = await fetch(`/api/characters/${args.cid}/costumes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: args.name }),
    });
    return ((await r.json()) as { id?: string }).id ?? '';
  }, { cid: characterId, name });
  expect(id, 'the costume was not created').not.toBe('');
  return id;
}

async function crestBytes(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d');
    if (g === null) return '';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 320, 320);
    g.fillStyle = '#1d3f7a';
    g.beginPath();
    g.arc(160, 160, 118, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL('image/png').split(',')[1] ?? '';
  });
  return Buffer.from(base64, 'base64');
}

async function embroider(page: Page, characterId: string, costumeId: string): Promise<void> {
  await page.goto(`/embroidery?character=${characterId}&costume=${costumeId}`);
  await expect(page.getByTestId('emb-costume')).toHaveValue(costumeId);
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await crestBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  await page.getByTestId('emb-garment-jacket').click();
  await page.getByTestId('emb-placement-left-chest').click();
  await page.getByTestId('emb-save').click();
  await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
}

async function measure(page: Page, characterId: string): Promise<void> {
  // The measurements form is on the profile's Measurements tab (the teacher's profile, 2 December 2026).
  await page.goto(`/characters/${characterId}/measurements`);
  await page.getByTestId('field-heightCm').fill('170');
  await page.getByTestId('save-measurements').click();
  await expect(page.getByTestId('saved')).toBeVisible({ timeout: 15_000 });
}

async function describeCostume(page: Page, characterId: string, costumeId: string): Promise<void> {
  await page.goto(`/characters/${characterId}`);
  const top = await page.evaluate(async (args) => {
    const read = await fetch(`/api/costumes/${args.co}`);
    const costume = await read.json() as { config: Record<string, unknown>; version: string };
    const r = await fetch(`/api/costumes/${args.co}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        /* The token this read returned. `config` is replaced wholesale, so a
           write without it is refused rather than allowed to erase whatever
           changed in the meantime. */
        version: costume.version,
        config: { ...costume.config, components: { top: 'Boned bodice', bottom: null, outerwear: null, footwear: null } },
      }),
    });
    return r.ok;
  }, { co: costumeId });
  expect(top, 'the costume could not be described').toBe(true);
}

/** A specification for this character, made through the list opened ON the
 * character — the deep link this feature adds. Returns the specification id. */
async function createSpec(page: Page, characterId: string, name: string): Promise<string> {
  await page.goto(`/measurements/specs?character=${characterId}`);
  await expect(page.getByTestId('new-spec-form')).toBeVisible();
  await expect(page.getByTestId('spec-character')).toHaveValue(characterId);
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  const id = /specs\/([0-9a-f-]+)$/.exec(page.url())?.[1] ?? '';
  expect(id, 'no specification id in the URL').not.toBe('');
  await expect(page.getByTestId('spec-editor-character')).toHaveValue(characterId);
  return id;
}

/** `createSpec`, then a reference picture stored on it. */
async function specifyWithReference(page: Page, characterId: string, name: string): Promise<string> {
  const id = await createSpec(page, characterId, name);
  await page.getByTestId('actor-mode-reference').click();
  await page.getByTestId('reference-input').setInputFiles({
    name: 'figure.svg', mimeType: 'image/svg+xml', buffer: REFERENCE_SVG,
  });
  await expect(page.getByTestId('reference-image-save'))
    .toContainText('stored with this specification', { timeout: 20_000 });
  return id;
}

const step = (page: Page, key: string) => page.getByTestId(`sheet-step-${key}`);
const action = (page: Page, key: string) => page.getByTestId(`sheet-step-${key}-action`);
const says = (page: Page, key: string) => page.getByTestId(`sheet-step-${key}-says`);

test.describe('the costume sheet as the workflow hub', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('sheet-hub');
    await useSession(context, org);
  });

  test('every step reports what is stored, and links to where it is made — with the identity kept', async ({ page }) => {
    test.setTimeout(240_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await describeCostume(page, a, a1);
    await measure(page, a);
    await embroider(page, a, a1);
    const specId = await specifyWithReference(page, a, 'Court fitting');

    await page.goto(sheet(a, a1));
    await expect(page.getByTestId('sheet-workflow')).toBeVisible();
    await expect(step(page, 'costume')).toHaveAttribute('data-state', 'described');
    await expect(action(page, 'costume')).toHaveAttribute('href', `/characters/${a}?costume=${a1}`);
    await expect(step(page, 'measurements')).toHaveAttribute('data-state', 'taken');
    await expect(action(page, 'measurements')).toHaveAttribute('href', `/characters/${a}?costume=${a1}`);
    await expect(step(page, 'embroidery')).toHaveAttribute('data-state', 'designed');
    await expect(action(page, 'embroidery')).toHaveAttribute('href', `/embroidery?character=${a}&costume=${a1}`);
    await expect(step(page, 'specification')).toHaveAttribute('data-state', 'linked');
    await expect(step(page, 'specification')).toContainText('Court fitting');
    await expect(action(page, 'specification')).toHaveAttribute('href', `/measurements/specs/${specId}`);
    /* The reference is a fact of the specification, surfaced here for the
       first time anywhere but its own tab. */
    await expect(step(page, 'reference')).toHaveAttribute('data-state', 'stored');
    await expect(step(page, 'reference')).toContainText('front');
    await expect(action(page, 'reference')).toHaveAttribute('href', `/measurements/specs/${specId}`);
    await expect(step(page, 'print')).toHaveAttribute('data-state', 'ready');

    /* RELOAD: every state is read from the store, not remembered. */
    await page.reload();
    await expect(step(page, 'reference')).toHaveAttribute('data-state', 'stored');
    await expect(step(page, 'embroidery')).toHaveAttribute('data-state', 'designed');
  });

  test('a bare costume says what is missing at every step, and each link makes it for this character', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Bare look');
    await page.goto(sheet(a, a1));
    await expect(page.getByTestId('sheet-workflow')).toBeVisible();
    await expect(step(page, 'costume')).toHaveAttribute('data-state', 'undescribed');
    await expect(step(page, 'measurements')).toHaveAttribute('data-state', 'missing');
    await expect(step(page, 'embroidery')).toHaveAttribute('data-state', 'missing');
    await expect(step(page, 'specification')).toHaveAttribute('data-state', 'missing');
    await expect(step(page, 'reference')).toHaveAttribute('data-state', 'no-specification');
    await expect(action(page, 'costume')).toHaveAttribute('href', `/characters/${a}?costume=${a1}`);
    await expect(action(page, 'embroidery')).toHaveAttribute('href', `/embroidery?character=${a}&costume=${a1}`);
    /* A new specification, made FOR Vesna — the list is opened on her. */
    await expect(action(page, 'specification')).toHaveAttribute('href', `/measurements/specs?character=${a}`);
    /* No reference can exist without a specification: the same door. */
    await expect(action(page, 'reference')).toHaveAttribute('href', `/measurements/specs?character=${a}`);
  });

  test('the character page opened on a costume selects that costume, and refuses another character\'s', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const b = await seedCharacter(org, 'DRAGUTIN', 'Dragutin');
    const a1 = await createCostume(page, a, 'Court jacket');
    const a2 = await createCostume(page, a, 'Travelling coat');
    const b1 = await createCostume(page, b, 'Field uniform');

    /* Without a link: the first costume, as always. */
    await page.goto(`/characters/${a}`);
    await expect(page.getByTestId('costume-name')).toHaveValue('Court jacket');
    await expect(page.getByTestId('costume-link-note')).toHaveCount(0);
    /* Linked: the second, not the first. */
    await page.goto(`/characters/${a}?costume=${a2}`);
    await expect(page.getByTestId('costume-name')).toHaveValue('Travelling coat');
    await expect(page.getByTestId('preview-sheet-link')).toHaveAttribute('href', sheet(a, a2));
    /* Dragutin's costume under Vesna's name: nothing selected, and said. */
    await page.goto(`/characters/${a}?costume=${b1}`);
    await expect(page.getByTestId('costume-link-note')).toBeVisible();
    await expect(page.getByTestId('costume-link-note')).toContainText('Vesna');
    await expect(page.getByTestId('editor-blank')).toBeVisible();
    await expect(page.getByTestId('costume-name')).toHaveCount(0);
    /* An id that names nothing: the same honesty. */
    await page.goto(`/characters/${a}?costume=${NOWHERE}`);
    await expect(page.getByTestId('costume-link-note')).toBeVisible();
    await expect(page.getByTestId('editor-blank')).toBeVisible();
  });

  test('the specification list opened on a character makes the specification for that character', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    await page.goto(`/measurements/specs?character=${a}`);
    /* The form is already open and already says who it is for. */
    await expect(page.getByTestId('new-spec-form')).toBeVisible();
    await expect(page.getByTestId('spec-character')).toHaveValue(a);
    await expect(page.getByTestId('spec-link-note')).toHaveCount(0);
    /* One column for the character: there is no size range to type, so the
       field is not offered as though typing into it did something. Choose
       the general chart and it comes back; choose her again and it goes. */
    await expect(page.getByTestId('spec-sizes-input')).toHaveCount(0);
    await page.getByTestId('spec-character').selectOption('');
    await expect(page.getByTestId('spec-sizes-input')).toBeVisible();
    await page.getByTestId('spec-character').selectOption(a);
    await expect(page.getByTestId('spec-sizes-input')).toHaveCount(0);
    await page.getByTestId('spec-name-input').fill('Court fitting');
    await Promise.all([
      page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
      page.getByTestId('create-spec').click(),
    ]);
    await expect(page.getByTestId('spec-editor-character')).toHaveValue(a);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');

    /* Without a link the list opens as it always has. */
    await page.goto('/measurements/specs');
    await expect(page.getByTestId('new-spec-form')).toHaveCount(0);
    /* A character who is not in this production: the plain form, and a note. */
    await page.goto(`/measurements/specs?character=${NOWHERE}`);
    await expect(page.getByTestId('spec-link-note')).toBeVisible();
    await expect(page.getByTestId('spec-link-note')).toContainText('production');
    await expect(page.getByTestId('spec-character')).toHaveValue('');
  });

  test('from the sheet to the costume and back, the costume stays the one on the sheet', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    await createCostume(page, a, 'Court jacket');
    const a2 = await createCostume(page, a, 'Travelling coat');
    await page.goto(sheet(a, a2));
    await action(page, 'costume').click();
    await expect(page).toHaveURL(new RegExp(`/characters/${a}\\?costume=${a2}$`));
    await expect(page.getByTestId('costume-name')).toHaveValue('Travelling coat');
    await page.getByTestId('preview-sheet-link').click();
    await expect(page).toHaveURL(new RegExp(sheet(a, a2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
    await expect(page.getByTestId('sheet-costume-name')).toHaveText('Travelling coat');
  });
  /* TWO SPECIFICATIONS FOR ONE CHARACTER — the shape the dev database holds,
     four deep. Each is named, told apart from the next, and the door is the
     list: choosing one of them by its position in a list somebody else sorts
     is the thing this repo bans. The reference is a fact of ONE of them, and
     the row says which. */
  test('two specifications: the sheet names both, and sends you to the list rather than to one of them by position', async ({ page }) => {
    test.setTimeout(180_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await specifyWithReference(page, a, 'Court fitting');
    await createSpec(page, a, 'Second fitting');

    await page.goto(sheet(a, a1));
    await expect(step(page, 'specification')).toHaveAttribute('data-state', 'linked');
    /* Either order — the list's order is the API's, not this page's claim. */
    await expect(says(page, 'specification')).toHaveText(new RegExp(
      '^(Court fitting · draft · 0 measurements; Second fitting · draft · 0 measurements'
      + '|Second fitting · draft · 0 measurements; Court fitting · draft · 0 measurements)$',
    ));
    await expect(action(page, 'specification')).toHaveAttribute('href', '/measurements/specs');
    await expect(step(page, 'reference')).toHaveAttribute('data-state', 'stored');
    await expect(says(page, 'reference')).toContainText('Court fitting');
    await expect(says(page, 'reference')).toContainText('front');
    await expect(says(page, 'reference')).not.toContainText('Second fitting');
    await expect(action(page, 'reference')).toHaveAttribute('href', '/measurements/specs');
  });

  /* A DESIGN FROM BEFORE THERE WAS A GARMENT TO SAVE — the shape the dev
     database still holds. Still a designed step; the row says no garment was
     saved, in words, rather than running a sentence into a label. */
  test('a design saved with no garment is still a designed step, and says that no garment was saved', async ({ page }) => {
    test.setTimeout(150_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await embroider(page, a, a1);
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`update costumes set config = jsonb_set(config, '{embroidery,garment}', 'null'::jsonb)
                where id = ${a1}::uuid`;
    } finally { await sql.end({ timeout: 5 }); }

    await page.goto(sheet(a, a1));
    await expect(step(page, 'embroidery')).toHaveAttribute('data-state', 'designed');
    /* The thread count is the studio's reading of the picture, not this
       page's claim — the claim here is the sentence around it. */
    await expect(says(page, 'embroidery'))
      .toHaveText(/^crest\.png · Satin · \d+\sthreads? · Left chest · no garment saved with this design$/);
    await expect(action(page, 'embroidery')).toHaveAttribute('href', `/embroidery?character=${a}&costume=${a1}`);
  });
});
