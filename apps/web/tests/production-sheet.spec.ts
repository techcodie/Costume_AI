/**
 * ══ THE PRODUCTION MEASUREMENT SHEET — PHASE 10 ══
 *
 * The sheet a costume department hands to a tailor, printed from the fitting
 * workspace. Every claim here is about WHERE ITS NUMBERS COME FROM and WHOSE
 * THEY ARE:
 *
 *   · a character's sheet carries that character's own values, with units,
 *     type, tolerance and notes — and a size chart says it is generic, so no
 *     XS column is ever read as a person;
 *   · every value is the specification's own stored measurement — the one
 *     Body Points, Measure and a body type write — checked row by row against
 *     the server BY ID, never by where a row sits;
 *   · what is not stored (a session-only height, a body type's values that
 *     have no stored home) is said to be not stored, never printed as a value;
 *   · absent metadata is a dash, never an invented name;
 *   · Draft and Final are the specification's own status, carried as they are;
 *   · it prints: controls hidden, rows kept whole, the header repeated.
 */
import { createHash } from 'node:crypto';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { pomBodyCm } from '../lib/fit';
import { bodyTypePreset } from '../lib/body-types';
import type { MeasurementSpecificationDetail } from '../lib/api';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

/**
 * A SCENE FINGERPRINT THE PARSER COULD ACTUALLY HAVE EMITTED.
 *
 * This fixture seeded `fp-<orgId>`, which is not a fingerprint — the parser's
 * is `sha256(...).slice(0, 32)`, 32 lowercase hex characters
 * (`packages/screenplay-parser/src/scenes.ts`). It did not matter until
 * migration 0070 moved `measurement_specifications` off the scene ROW UUID
 * onto the derived `p:<fingerprint>` key, with a CHECK pinning that shape and
 * a read that joins `('p:' || scenes.fingerprint) = scene_key`. A synthetic
 * value cannot satisfy either, so the spec's scene link resolved to no scene
 * and the picker rendered its clear button with no slug beside it.
 *
 * The same fixture flaw was found and fixed in `apps/api/test/`
 * (`dc40db3`); this is the web half of it. Fixed here rather than by
 * loosening the constraint or the join: the column is right and the fixture
 * was seeding something no parse could produce.
 */
function sceneFingerprint(seed: string): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, 32);
}

async function seedSceneAndCharacter(org: Seeded): Promise<{ sceneId: string; characterId: string }> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}::uuid, ${org.projectId}::uuid,
              ${org.orgId.replace(/-/g, '').slice(0, 64).padEnd(64, '0')}, 'fountain', 'e2e')
      returning id`;
    const [scene] = await sql<{ id: string }[]>`
      insert into scenes (
        org_id, project_id, script_id, scene_index, order_key, fingerprint,
        slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id
      ) values (
        ${org.orgId}::uuid, ${org.projectId}::uuid, ${script?.id ?? ''}::uuid, 0, 1000,
        ${sceneFingerprint(org.orgId)}, ${`sfp-${org.orgId}`}, 0, 'INT. WAR ROOM - NIGHT',
        ${sql.array(['WAR ROOM'])}, 'The room is cold.', 'slug.intext.v1'
      ) returning id`;
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'HERO', 'Hero', 1, 1)
      returning id`;
    return { sceneId: scene?.id ?? '', characterId: character?.id ?? '' };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function createSpecification(page: Page, name: string): Promise<string> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  const id = /specs\/([0-9a-f-]+)$/.exec(page.url())?.[1];
  if (id === undefined) throw new Error('no specification id in the URL');
  return id;
}

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

/** A-B across the front grid: 10 units, which is 100cm on a new specification. */
async function measureOnCanvas(page: Page): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, 2);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, 12, 2),
  ]);
}

const pomPatch = (r: { url(): string; request(): { method(): string } }): boolean =>
  r.url().includes('/poms/') && !r.url().includes('/values/') && r.request().method() === 'PATCH';
const specPatch = (r: { url(): string; request(): { method(): string } }): boolean =>
  r.url().includes('/measurement-specs/') && !r.url().includes('/poms') && r.request().method() === 'PATCH';

async function nameMeasurement(page: Page, key: string, name: string): Promise<void> {
  const input = page.getByTestId(`name-${key}`);
  await input.fill(name);
  await Promise.all([page.waitForResponse(pomPatch), input.blur()]);
}

async function fillPom(page: Page, testId: string, value: string): Promise<void> {
  await Promise.all([page.waitForResponse(pomPatch), page.getByTestId(testId).fill(value)]);
}

/** Pick the character: on a specification with no measurements yet this
 * reshapes it into that character's own one-column table. */
async function makeCharacterSheet(page: Page, characterId: string): Promise<void> {
  await Promise.all([
    page.waitForResponse(specPatch),
    page.getByTestId('spec-editor-character').selectOption(characterId),
  ]);
  await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
}

/** The Chest measurement, tagged chest — so the body's Bust is bound to it. */
async function chestMeasurement(page: Page): Promise<void> {
  await measureOnCanvas(page);
  await nameMeasurement(page, 'AB', 'Chest');
  await Promise.all([page.waitForResponse(pomPatch), page.getByTestId('region-AB').selectOption('chest')]);
}

async function openSheet(page: Page, id: string): Promise<void> {
  await page.goto(`/measurements/specs/${id}/print`);
  await expect(page.getByTestId('print-sheet')).toBeVisible();
}

async function openEditor(page: Page, id: string): Promise<void> {
  await page.goto(`/measurements/specs/${id}`);
  await expect(page.getByTestId('spec-editor')).toBeVisible();
}

async function openMeasure(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-points').click();
  await page.getByTestId('body-point-tool-measure').click();
  await page.getByTestId('body-grid-unit-cm').click();
  await expect(page.getByTestId('body-measure-bar')).toBeVisible();
}

/** The server's own copy of the specification — what every printed number
 * must be, checked by measurement id. */
async function serverSpec(page: Page, id: string): Promise<MeasurementSpecificationDetail> {
  const r = await page.request.get(`/api/measurement-specs/${id}`);
  expect(r.ok()).toBe(true);
  return await r.json() as MeasurementSpecificationDetail;
}

/** Every printed measurement row equals its stored measurement — paired by
 * id, and never vacuously: the caller says how many rows there must be. */
async function expectRowsMatchServer(page: Page, id: string, rows: number): Promise<void> {
  const printed = page.locator('[data-testid="print-table"] tbody tr[data-pom-id]');
  await expect(printed).toHaveCount(rows);
  const spec = await serverSpec(page, id);
  const byId = new Map(spec.poms.map((p) => [p.id, p]));
  for (let i = 0; i < rows; i += 1) {
    const row = printed.nth(i);
    const pomId = await row.getAttribute('data-pom-id');
    const pom = pomId === null ? undefined : byId.get(pomId);
    expect(pom, `printed row ${String(pomId)} is a stored measurement`).toBeDefined();
    if (pom === undefined) continue;
    await expect(row).toHaveAttribute('data-body-cm', (pomBodyCm(pom, spec.baseSizeLabel) ?? Number.NaN).toFixed(2));
  }
}

test.describe('the production measurement sheet', () => {
  test('a character’s sheet: their own values with type, units, tolerance and notes — absent fields are dashes, never invented', async ({ page, context }) => {
    const org = await seedOrg('production-character');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const id = await createSpecification(page, 'Hero Costume');
    await makeCharacterSheet(page, characterId);
    await measureOnCanvas(page);
    await nameMeasurement(page, 'AB', 'Chest');
    await fillPom(page, 'tolerance-AB', '0.5');
    await fillPom(page, 'notes-AB', 'Ease over the ribs');

    await openSheet(page, id);
    await expect(page.getByTestId('print-sheet')).toHaveAttribute('data-sheet-kind', 'character');
    await expect(page.getByTestId('print-sheet-kind')).toContainText('the measurements of Hero');
    await expect(page.getByTestId('print-character')).toHaveText('Hero');
    /* The production house: this account's own name — nothing invented. */
    await expect(page.getByTestId('print-production-house')).toHaveText('production-character');
    await expect(page.getByTestId('print-production-house')).toHaveAttribute('data-source', 'org');
    await expect(page.getByTestId('print-unit')).toHaveText('centimetres');
    await expect(page.getByTestId('print-status')).toHaveText('Draft');

    const table = page.getByTestId('print-table');
    /* Value source (Update 5, Prompt 14g): every row says where its number came
       from — this one is two points placed on the grid — and the tolerance,
       typed with no reason chosen, says that too. */
    await expect(table.locator('thead th'))
      .toHaveText(['Point of Measure', 'Points', 'Type', 'Body (cm)', 'Value source', 'Tolerance (±, as set)', 'Notes']);
    const row = page.getByTestId('print-pom-AB');
    await expect(row.locator('td')).toHaveText([
      'Chest', 'A–B', 'Point-to-point', '100', 'From points placed on the grid or a photo',
      '±0.5cm · typed, no reason given', 'Ease over the ribs',
    ]);
    /* The tolerance a cutter works to says it was a person's: set, not defaulted. */
    await expect(page.getByTestId('print-tolerance-AB')).toHaveAttribute('data-source', 'person');
    await expect(page.getByTestId('print-tolerance-AB')).toHaveAttribute('data-tolerance-source', 'typed');
    /* One person, one column: no size is printed, no grade, no base. */
    await expect(table.locator('thead')).not.toContainText('XS');
    await expect(page.getByTestId('print-base-size')).toHaveCount(0);
    await expect(page.getByTestId('print-base-size-none')).toHaveCount(0);

    /* Optional metadata that nobody set: a dash, under its own id — never a
       value, and never a placeholder that reads like one. */
    for (const field of ['print-scene', 'print-location', 'print-section', 'print-garment']) {
      await expect(page.getByTestId(field), field).toHaveCount(0);
      await expect(page.getByTestId(`${field}-none`), field).toHaveText('—');
    }
    await expectRowsMatchServer(page, id, 1);
  });

  /**
   * THE ONE STATE ON THIS SURFACE THAT WAS NOT A PANEL (§8.5): any failure
   * other than a 404 printed one bare sentence. Not an id at all is the
   * reliable way to reach it — the API refuses that with a 400 rather than
   * calling it missing.
   */
  test('a sheet the server refuses is a panel that says so, never a bare sentence', async ({ page, context }) => {
    const org = await seedOrg('production-refused');
    await useSession(context, org);
    await page.goto('/measurements/specs/not-a-specification/print');
    await expect(page.getByTestId('spec-print-unavailable')).toBeVisible();
    await expect(page.getByTestId('spec-print-unavailable-reason')).toContainText('The server answered 400');
    await expect(page.getByTestId('spec-print-unavailable-back')).toHaveAttribute('href', '/measurements/specs');
    await expect(page.getByText('Could not load this specification.')).toHaveCount(0);
  });

  test('a size chart says it is generic — no size column is a person — and marks the base size and the grade', async ({ page, context }) => {
    const org = await seedOrg('production-size-chart');
    await useSession(context, org);
    const id = await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await nameMeasurement(page, 'AB', 'Chest');
    await fillPom(page, 'grade-AB', '4');

    await openSheet(page, id);
    await expect(page.getByTestId('print-sheet')).toHaveAttribute('data-sheet-kind', 'size-chart');
    await expect(page.getByTestId('print-sheet-kind')).toHaveText('Size chart — generic sizes, not the measurements of a person.');
    await expect(page.getByTestId('print-character-none')).toHaveText('—');
    await expect(page.getByTestId('print-base-size')).toHaveText('M');
    await expect(page.getByTestId('print-table').locator('thead th[data-base="true"]')).toHaveText('M (base)');
    await expect(page.getByTestId('print-grade-AB')).toHaveText('4cm per size');
    const row = page.getByTestId('print-pom-AB');
    await expect(row.locator('td.print-sheet__base')).toHaveText('100');
    await expect(row).toContainText('92');
    await expect(row).toContainText('108');
    /* And the body model says it is drawn from a SIZE, not a person. */
    await expect(page.getByTestId('print-body-model')).toContainText('a size, not a person');
    await expectRowsMatchServer(page, id, 1);
  });

  test('the production house is the project’s own when it has one', async ({ page, context }) => {
    const org = await seedOrg('production-house-account');
    await useSession(context, org);
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`update projects set production_house = 'Marigold Pictures' where id = ${org.projectId}::uuid`;
    } finally {
      await sql.end({ timeout: 5 });
    }
    const id = await createSpecification(page, 'Coat');
    await openSheet(page, id);
    await expect(page.getByTestId('print-production-house')).toHaveText('Marigold Pictures');
    await expect(page.getByTestId('print-production-house')).toHaveAttribute('data-source', 'project');
  });

  test('costume, scene, location and section appear when they are set', async ({ page, context }) => {
    const org = await seedOrg('production-context');
    await useSession(context, org);
    const { sceneId, characterId } = await seedSceneAndCharacter(org);
    const id = await createSpecification(page, 'War Room Look');
    await page.getByTestId('scene-picker-script').selectOption({ index: 1 });
    await Promise.all([page.waitForResponse(specPatch), page.getByTestId('scene-picker-scene').selectOption(sceneId)]);
    await expect(page.getByTestId('scene-current')).toContainText('WAR ROOM');
    const location = page.getByTestId('spec-editor-location');
    await location.fill('Stage 4, backlot');
    await Promise.all([page.waitForResponse(specPatch), location.blur()]);
    await Promise.all([page.waitForResponse(specPatch), page.getByTestId('section-bottom').click()]);
    await makeCharacterSheet(page, characterId);
    await page.getByTestId('actor-mode-simulation').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/measurement-specs/') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-garment-type').selectOption('skirt'),
    ]);

    await openSheet(page, id);
    await expect(page.getByTestId('print-character')).toHaveText('Hero');
    await expect(page.getByTestId('print-scene')).toContainText('WAR ROOM');
    await expect(page.getByTestId('print-location')).toHaveText('Stage 4, backlot');
    await expect(page.getByTestId('print-section')).toHaveText('Bottom');
    await expect(page.getByTestId('print-garment')).toHaveText('Skirt');
    for (const field of ['print-character', 'print-scene', 'print-location', 'print-section', 'print-garment']) {
      await expect(page.getByTestId(`${field}-none`), field).toHaveCount(0);
    }
  });

  test('the sheet reads the SAME measurement Body Points edits — a session-only value is said not to be stored', async ({ page, context }) => {
    const org = await seedOrg('production-one-source');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const id = await createSpecification(page, 'Hero Costume');
    await makeCharacterSheet(page, characterId);
    await chestMeasurement(page);

    await openMeasure(page);
    const bust = page.getByTestId('body-measure-input-bust');
    await expect(bust).toHaveValue('100');
    await Promise.all([page.waitForResponse(pomPatch), bust.fill('96.5')]);
    await bust.blur();
    /* Height is a place a tape goes (0068), but nothing in this table is tagged
       so: the workspace holds the typed value for the session only. */
    const height = page.getByTestId('body-measure-input-height');
    await height.fill('170');
    await height.blur();

    await openSheet(page, id);
    await expect(page.getByTestId('print-pom-AB')).toHaveAttribute('data-body-cm', '96.50');
    await expect(page.getByTestId('print-pom-AB')).toContainText('96.5');
    await expect(page.getByTestId('print-body-bust')).toHaveAttribute('data-state', 'bound');
    await expect(page.getByTestId('print-body-bust')).toHaveAttribute('data-body-cm', '96.50');
    await expect(page.getByTestId('print-body-bust')).toContainText('From “Chest”');
    /* The session height is NOT on paper as a value — and the sheet says why. */
    await expect(page.getByTestId('print-body-height')).toHaveAttribute('data-state', 'unmeasured');
    await expect(page.getByTestId('print-body-height')).toHaveAttribute('data-body-cm', '');
    await expect(page.getByTestId('print-body-height')).toContainText('Not measured');
    await expect(page.getByTestId('print-body-height')).not.toContainText('170');
    await expect(page.getByTestId('print-body-waist')).toHaveAttribute('data-state', 'unmeasured');
    await expect(page.getByTestId('print-body-not-stored')).toContainText('reference image');
    await expectRowsMatchServer(page, id, 1);

    /* And a later edit reaches a freshly opened sheet. */
    await openEditor(page, id);
    await openMeasure(page);
    const again = page.getByTestId('body-measure-input-bust');
    await expect(again).toHaveValue('96.5');
    await Promise.all([page.waitForResponse(pomPatch), again.fill('102')]);
    await again.blur();
    await openSheet(page, id);
    await expect(page.getByTestId('print-pom-AB')).toHaveAttribute('data-body-cm', '102.00');
    await expectRowsMatchServer(page, id, 1);
  });

  test('a body type’s saved values are the sheet’s values; its session-only values are not claimed', async ({ page, context }) => {
    const org = await seedOrg('production-body-type');
    await useSession(context, org);
    const { characterId } = await seedSceneAndCharacter(org);
    const id = await createSpecification(page, 'Hero Costume');
    await makeCharacterSheet(page, characterId);
    await chestMeasurement(page);

    await openMeasure(page);
    const curvy = bodyTypePreset('curvy');
    await page.getByTestId('body-type-select').selectOption('curvy');
    /* The chest is SAVED on the specification, so replacing it is asked about. */
    await expect(page.getByTestId('body-type-confirm')).toContainText('Bust');
    await Promise.all([page.waitForResponse(pomPatch), page.getByTestId('body-type-apply').click()]);

    await openSheet(page, id);
    await expect(page.getByTestId('print-pom-AB'))
      .toHaveAttribute('data-body-cm', curvy.measurements.bust.toFixed(2));
    await expect(page.getByTestId('print-body-bust')).toHaveAttribute('data-body-cm', curvy.measurements.bust.toFixed(2));
    /* Curvy's waist had nowhere to be stored on this specification — so the
       sheet does not print it, and says the waist is not measured here. */
    await expect(page.getByTestId('print-body-waist')).toHaveAttribute('data-state', 'unmeasured');
    await expect(page.getByTestId('print-body-waist')).not.toContainText(String(curvy.measurements.waist));
    await expectRowsMatchServer(page, id, 1);
  });

  test('Draft stays Draft until the specification is finalized — printing never finalizes it', async ({ page, context }) => {
    const org = await seedOrg('production-status');
    await useSession(context, org);
    const id = await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);

    await openSheet(page, id);
    await expect(page.getByTestId('print-status')).toHaveText('Draft');
    await openEditor(page, id);
    await expect(page.getByTestId('spec-status')).toHaveText('Draft');

    await page.getByTestId('finalize-spec').click();
    await Promise.all([page.waitForResponse(specPatch), page.getByTestId('finalize-continue').click()]);
    await expect(page.getByTestId('spec-status')).toHaveText('Finalized');
    await openSheet(page, id);
    await expect(page.getByTestId('print-status')).toHaveText('FINALIZED');
  });

  test('every figure is set in the mono face, the sheet says where each column comes from, and an unset tolerance is a dash that says so', async ({ page, context }) => {
    const org = await seedOrg('production-provenance');
    await useSession(context, org);
    const id = await createSpecification(page, 'Provenance');
    await measureOnCanvas(page);
    await nameMeasurement(page, 'AB', 'Chest');
    await openSheet(page, id);

    /* Where each column comes from, on the paper. A size chart has five
       entries (body, grade, tolerance, ease, garment); the count comes first
       so an empty list cannot pass the text checks below vacuously. */
    const provenance = page.getByTestId('print-provenance');
    await expect(provenance.locator('dt')).toHaveCount(5);
    await expect(provenance).toContainText('no default tolerance');
    await expect(provenance).toContainText('A dash is ungraded');
    await expect(provenance).toContainText('not as a standard');
    await expect(provenance).toContainText('Derived: body + ease');

    /* Nobody set a tolerance or a grade: dashes, and the tolerance cell says
       it is unset rather than reading as a product default. */
    await expect(page.getByTestId('print-tolerance-AB')).toHaveText('—');
    await expect(page.getByTestId('print-tolerance-AB')).toHaveAttribute('data-source', 'unset');
    await expect(page.getByTestId('print-grade-AB')).toHaveText('—');

    /* EVERY FIGURE IN MONO: the value cells, the grade and tolerance cells,
       the body-model values and the printed date all render in the mono
       face. Checked as the computed font, not the class. */
    const figures = page.locator('.print-sheet__value, .print-sheet__figure');
    const count = await figures.count();
    expect(count).toBeGreaterThan(8);
    for (let i = 0; i < count; i += 1) {
      await expect(figures.nth(i)).toHaveCSS('font-family', /JetBrains Mono/);
    }
    /* The header date is the moment of printing, labelled as such — never a
       fitting date, which is the pencil line at the bottom. */
    await expect(page.getByTestId('print-printed')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.locator('.print-sheet__meta')).toContainText('Printed');
    await expect(page.locator('.print-sheet__meta dt')).not.toHaveText([/^Date$/]);
  });

  test('it prints: the controls hide, rows stay whole, the header repeats, and there is room to write', async ({ page, context }) => {
    const org = await seedOrg('production-print');
    await useSession(context, org);
    const id = await createSpecification(page, 'Bomber Jacket');
    await measureOnCanvas(page);
    await openSheet(page, id);

    await expect(page.getByTestId('print-now')).toBeVisible();
    await expect(page.getByTestId('print-back')).toHaveAttribute('href', `/measurements/specs/${id}`);
    await expect(page.getByTestId('print-fitting-notes').locator('.print-sheet__lines span')).toHaveCount(5);

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('print-now')).toBeHidden();
    await expect(page.getByTestId('print-back')).toBeHidden();
    await expect(page.getByTestId('print-table')).toBeVisible();
    await expect(page.getByTestId('print-fitting-notes')).toBeVisible();
    const thead = page.getByTestId('print-table').locator('thead');
    expect(await thead.evaluate((el) => getComputedStyle(el).display)).toBe('table-header-group');
    const row = page.getByTestId('print-pom-AB');
    expect(await row.evaluate((el) => getComputedStyle(el).breakInside)).toBe('avoid');
    /* Paper is white: the screen's warm ground does not print. */
    for (const target of [page.getByTestId('print-sheet'), page.locator('body'), page.locator('html')]) {
      expect(await target.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    }

    await page.emulateMedia({ media: 'screen' });
    await page.getByTestId('print-back').click();
    await expect(page.getByTestId('spec-editor')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/measurements/specs/${id}$`));
  });

  test('there is no second measurement source: the sheet fetches the specification, the account and the projects — nothing else', () => {
    /* The page AND the one helper it reads the production house through:
       the projects call moved into lib/production-house.ts so a second sheet
       could share it, and a scan of the page alone would have read that move
       as the call disappearing. Both files together are the claim. */
    const strip = (file: string): string => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const source = strip(path.join(HERE, '..', 'app', 'measurements', 'specs', '[id]', 'print', 'page.tsx'))
      + '\n' + strip(path.join(HERE, '..', 'lib', 'production-house.ts'));
    const paths = [...source.matchAll(/apiFetch<[^>]*>\(\s*session,\s*[`']([^`']+)[`']/g)].map((m) => m[1]);
    expect(paths.sort()).toEqual(
      ['/v1/measurement-specifications/${id}?projectId=${session.projectId}', '/v1/orgs/current', '/v1/projects${query}'].sort(),
    );
    expect(source).not.toMatch(/localStorage|sessionStorage|\bfetch\(/);
    /* The body section is the workspace's own binding, not a re-derivation. */
    expect(source).toMatch(/bindMeasurements\(spec\.poms, spec\.baseSizeLabel, \{\}\)/);
  });
});
