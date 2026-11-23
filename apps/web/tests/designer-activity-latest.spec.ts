/**
 * ══ DESIGNER HOUSE SHOWS ITS LATEST ACTIVITY, AND THE REST WHEN ASKED ══
 * (before the deploy — the leftover clutter, 23 November 2026)
 *
 * Recent activity listed every event the feed sends, thirty of them, each
 * dated in the monospaced face. It now shows the latest eight; "See all"
 * shows the rest of the same feed and "Show fewer" goes back; with eight or
 * fewer there is nothing more to see, so no link. Dates are in the regular
 * face.
 *
 * Events are addressed by identity (`data-event`: the kind and the row's id),
 * never by position or text. The notes are dated a minute apart, so "the
 * latest eight" has exactly one answer. A fresh org's feed is empty
 * (designer-home.spec.ts), so these notes are all it holds.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/** Adds research notes by the org's own member (the feed lists only your own), each `minutesAgo`; returns their ids in that order. */
async function addNotes(org: Seeded, minutesAgo: number[]): Promise<string[]> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const ids: string[] = [];
    for (const m of minutesAgo) {
      const [row] = await sql<{ id: string }[]>`insert into research_notes (org_id, title, created_by, created_at)
        values (${org.orgId}, ${`Fitting note ${m}`}, ${org.userId}, now() - make_interval(mins => ${m})) returning id`;
      if (row === undefined) throw new Error('the note was not inserted');
      ids.push(row.id);
    }
    return ids;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const asEvents = (ids: string[]): string[] => ids.map((id) => `note:${id}`);

test('Recent activity shows the latest eight; See all shows every event and Show fewer goes back', async ({ page, context }) => {
  const org = await seedOrg('dh-latest');
  await useSession(context, org);
  const events = page.getByTestId('designer-event');
  const order = (): Promise<(string | null)[]> => events.evaluateAll((els) => els.map((e) => e.getAttribute('data-event')));

  // Eight events: all are shown, and there is nothing more to see.
  const older = await addNotes(org, [12, 11, 10, 9, 8, 7, 6, 5]);
  await page.goto('/designer');
  await expect(events).toHaveCount(8);
  await expect(page.getByTestId('designer-activity-all')).toHaveCount(0);

  // Twelve: the four newest join at the top, and the four oldest move behind See all.
  const newer = await addNotes(org, [4, 3, 2, 1]);
  const newestFirst = [...newer.slice().reverse(), ...older.slice().reverse()];
  await page.reload();
  await expect(events).toHaveCount(8);
  expect(await order()).toEqual(asEvents(newestFirst.slice(0, 8)));

  const all = page.getByTestId('designer-activity-all');
  await expect(all).toHaveAccessibleName('See all recent activity');
  await all.click();
  await expect(page).toHaveURL(/\/designer\?activity=all$/);
  await expect(events).toHaveCount(12);
  expect(await order()).toEqual(asEvents(newestFirst));

  await page.getByTestId('designer-activity-fewer').click();
  await expect(page).toHaveURL(/\/designer$/);
  await expect(events).toHaveCount(8);
  expect(await order()).toEqual(asEvents(newestFirst.slice(0, 8)));
});

test('an event’s row is preview36’s: its kind said in words with who, and when in the monospaced face', async ({ page, context }) => {
  const org = await seedOrg('dh-date-face');
  await useSession(context, org);
  const [note] = await addNotes(org, [1]);
  await page.goto('/designer');
  const row = page.locator(`[data-testid="designer-event"][data-event="note:${note}"]`);
  await expect(row.locator('time')).toBeVisible();
  // preview36's `.dw-act`: the label, then what kind of thing and who in the small line, and the time at the end in JetBrains Mono.
  await expect(row.locator('.dhome__event-kind')).toContainText('Research note');
  await expect(row.locator('time')).toHaveText(/ago$|^just now$/);
  // Distinct fallbacks, so a missing element can never make the two faces read as equal.
  const faces = await row.evaluate((li) => {
    const face = (selector: string, missing: string): string => {
      const el = li.querySelector(selector);
      return el === null ? missing : getComputedStyle(el).fontFamily;
    };
    return { date: face('time', 'no date element'), kind: face('.dhome__event-kind', 'no kind label') };
  });
  expect(faces.date, 'the time is in preview36’s monospaced face').toMatch(/mono/i);
  expect(faces.kind, 'the kind line is in the reading face').not.toMatch(/mono/i);
});
