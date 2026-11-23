/**
 * THE FIT CARD, ON PAPER (Update 5, Prompt 14f). Body-simulation work
 * requested by techcodie (Update 5, Prompt 14).
 *
 * In a fresh org, for a character with four numbers, a recorded gender and a
 * cast actor whose phone and email are on file:
 *
 *   - three figures, front, side and back, drawn on the gender's build;
 *   - every figure on the card in mono — counted first, so an empty card
 *     cannot pass the font check;
 *   - where the numbers came from, and when the card was printed;
 *   - the actor by name, and no phone, no email and no link to either.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';

const PHONE = '+44 20 7946 0000';
const EMAIL = 'ana.petrova@example.test';

test('the fit card: three figures, every figure in mono, where the numbers came from, and no way to reach the actor', async ({ page, context }) => {
  const org = await seedOrg('body-fit-card');
  await useSession(context, org);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let id = '';
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`;
    id = c?.id ?? '';
    await sql`insert into character_profiles (character_id, org_id, gender, updated_by)
              values (${id}::uuid, ${org.orgId}::uuid, 'female', ${org.userId}::uuid)`;
    await sql`
      insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, waist_cm, hips_cm,
        shirt_size, measured_on, measured_by)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${id}::uuid, 168, 102, 86, 96, 'M', '2026-11-12', 'Wardrobe — fitting 2')`;
    const [p] = await sql<{ id: string }[]>`
      insert into performers (org_id, name, phone, email, created_by)
      values (${org.orgId}::uuid, 'Ana Petrova', ${PHONE}, ${EMAIL}, ${org.userId}::uuid) returning id`;
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by)
              values (${id}::uuid, ${p?.id ?? ''}::uuid, ${org.orgId}::uuid, ${org.userId}::uuid)`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  await page.goto(`/characters/${id}/fit-card`);
  const card = page.getByTestId('fit-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('fit-card-character')).toHaveText('Vesna');
  await expect(page.getByTestId('fit-card-production')).toHaveText('body-fit-card Feature');
  await expect(page.getByTestId('fit-card-actor')).toHaveText('Ana Petrova');
  await expect(page.getByTestId('fit-card-build')).toHaveText('Drawn on an adult woman’s build (from the character’s gender)');

  const figures = page.getByTestId('fit-card-figures').locator('figure');
  await expect(figures).toHaveCount(3);
  for (const view of ['front', 'side', 'back']) {
    await expect(page.locator(`[data-testid="fit-card-figures"] figure[data-view="${view}"]`)).toHaveAttribute('data-state', 'drawn');
  }

  /* Four numbers in two units, and the one size recorded: nine figures. */
  const cells = card.locator('.bodyv__card-figure-text');
  await expect(cells).toHaveCount(9);
  await expect(page.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '102.0');
  await expect(page.getByTestId('fit-card-row-chestCm').locator('td')).toHaveText(['102', '40.2']);
  await expect(page.getByTestId('fit-card-row-kneeCm')).toHaveText(/Not measured/);
  const fonts = await cells.evaluateAll((els) => {
    const probe = document.createElement('span');
    probe.style.fontFamily = 'var(--font-mono)';
    document.body.append(probe);
    const mono = getComputedStyle(probe).fontFamily;
    probe.remove();
    return { mono, cells: els.map((e) => getComputedStyle(e).fontFamily) };
  });
  expect(fonts.mono).not.toBe('');
  expect(fonts.cells.filter((f) => f !== fonts.mono), 'a figure that is not in mono').toEqual([]);

  await expect(page.getByTestId('fit-card-provenance')).toHaveText(['Measured on 12 Nov 2026 by Wardrobe — fitting 2']);
  await expect(page.getByTestId('fit-card-printed')).toHaveText(/^Printed \S/);

  /* Inside the organisation only: no link to call or write, and neither the
     number nor any email-shaped text anywhere on the page. */
  await expect(page.locator('a[href^="tel:"], a[href^="mailto:"]')).toHaveCount(0);
  const text = await page.locator('body').innerText();
  expect(text).not.toContain('7946');
  expect(text).not.toMatch(/[^\s@]+@[^\s@]+\.[^\s@]+/);
});
