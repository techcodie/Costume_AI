/**
 * SCHEDULES AND CALL SHEETS (0151; the teacher's My Space "Schedules" and
 * "Call sheets"), by clicking: a fitting and a shoot day added on the board,
 * read back from the rows; the call sheet the shoot day derives — the scenes
 * in the day's order, the cast the parser found in them, each actor, each
 * costume made for those scenes — with a character's own call and the team's
 * notes saved; "Send to cast" emailing the actor who has an address and
 * recording the two it could not reach; the paper copy; and the data flowing
 * to the character's profile and the production's timeline. Text fields are
 * typed key by key, so a field that lost focus on its first keystroke fails.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const KEYS = [`p:${'1a'.repeat(16)}`, `p:${'2b'.repeat(16)}`, `p:${'3c'.repeat(16)}`];

interface Cast { vesna: string; drag: string; alexei: string; coat: string; tunic: string }

/** Two war-room scenes on the same slug (told apart by page), a numbered harbour scene, a cast with one reachable actor. */
async function seed(org: Seeded): Promise<Cast> {
  return withOwner(async (sql) => {
    await sql`insert into project_details (org_id, project_id, shoot_days, first_fitting_on, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, 12, '2030-01-02', ${org.userId}::uuid)`;
    const ch = async (name: string, scenes: number) => (await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, canonical_name, normalized, scene_count, speaking_scene_count)
      values (${org.orgId}, ${org.projectId}::uuid, ${name}, ${name}, ${scenes}, ${scenes}) returning id`)[0]?.id ?? '';
    const vesna = await ch('VESNA', 3);
    const drag = await ch('DRAGUTIN MILOSAVLJEVIC', 1);
    const alexei = await ch('ALEXEI', 1);
    const co = async (c: string, name: string, key: string) => (await sql<{ id: string }[]>`
      insert into costumes (org_id, project_id, character_id, name, scene_key) values (${org.orgId}, ${org.projectId}::uuid, ${c}::uuid, ${name}, ${key}) returning id`)[0]?.id ?? '';
    const coat = await co(vesna, 'Greatcoat', KEYS[0] ?? '');
    const tunic = await co(vesna, 'War room tunic', KEYS[1] ?? '');
    const pf = async (name: string, email: string | null) => (await sql<{ id: string }[]>`
      insert into performers (org_id, name, email, created_by) values (${org.orgId}, ${name}, ${email}, ${org.userId}::uuid) returning id`)[0]?.id ?? '';
    const anika = await pf('Anika Rao', 'anika@cast.test');
    const ravi = await pf('Ravi Menon', null);
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by) values
      (${vesna}::uuid, ${anika}::uuid, ${org.orgId}, ${org.userId}::uuid), (${drag}::uuid, ${ravi}::uuid, ${org.orgId}, ${org.userId}::uuid)`;
    const [s] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, parse_profile, warnings, status)
      values (${org.orgId}, ${org.projectId}::uuid, 'winter-letters.pdf', ${'f'.repeat(64)}, 'pdf', '0.1.0', 3, 3,
              ${sql.json({ style: 'intext' } as never)}, ${sql.json([] as never)}, 'ready') returning id`;
    const scenes: { slug: string; num: string | null; cast: [string, string][] }[] = [
      { slug: 'INT. WAR ROOM - NIGHT', num: null, cast: [[vesna, 'VESNA'], [drag, 'DRAGUTIN MILOSAVLJEVIC']] },
      { slug: 'INT. WAR ROOM - NIGHT', num: null, cast: [[vesna, 'VESNA'], [alexei, 'ALEXEI']] },
      { slug: 'EXT. HARBOUR - DAY', num: '14', cast: [[vesna, 'VESNA']] },
    ];
    for (let i = 0; i < scenes.length; i += 1) {
      const sc = scenes[i];
      if (sc === undefined) continue;
      const [row] = await sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint,
          slug_occurrence, slug, int_ext, location_parts, time_of_day, body, boundary_rule_id, eighths, eighths_source, page_start, page_end, display_number)
        values (${org.orgId}, ${org.projectId}::uuid, ${s?.id ?? ''}::uuid, ${i}, ${(i + 1) * 1000}, ${(KEYS[i] ?? '').slice(2)}, ${`sfp${i}`}, ${i}, ${sc.slug},
          ${sc.slug.startsWith('INT') ? 'INT' : 'EXT'}, ${sql.array(['PLACE'])}, ${sc.slug.endsWith('NIGHT') ? 'NIGHT' : 'DAY'}, ${`body ${i}`}, 'slug.intext.v1',
          ${6 + i}, 'measured', ${i + 1}, ${i + 1}, ${sc.num}) returning id`;
      for (const [cid, cue] of sc.cast) {
        await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
          values (${org.orgId}, ${row?.id ?? ''}::uuid, ${cid}::uuid, ${cue}, true, true, 1)`;
      }
    }
    return { vesna, drag, alexei, coat, tunic };
  });
}

const chip = (page: Page, id: string) => page.locator(`[data-testid="schedule-event"][data-event="${id}"]`);

test('a fitting and a shoot day are added on the board, and the shoot day\'s call sheet is derived, saved, sent and printed', async ({ page, context }) => {
  test.setTimeout(150_000);
  page.on('dialog', (d) => { void d.accept(); });
  const org = await seedOrg('sched-board');
  await useSession(context, org);
  const cast = await seed(org);
  await page.goto('/schedules');
  await pageReady(page);
  await expect(page.getByTestId('schedule-board')).toHaveAttribute('data-production', org.projectId);
  await expect(page.getByTestId('schedule-shoot-days')).toHaveText('0');

  // A fitting: VESNA, both her costumes, a place typed key by key.
  await page.getByTestId('schedule-add').click();
  const form = page.getByTestId('schedule-form');
  await form.locator('[data-testid="sf-kind"][data-kind="fitting"]').click();
  await form.getByTestId('sf-date').fill('2030-01-06');
  await form.getByTestId('sf-start').fill('10:00');
  await form.getByTestId('sf-end').fill('11:30');
  await form.getByTestId('sf-place').pressSequentially('Wardrobe room');
  await form.getByTestId('sf-character').selectOption(cast.vesna);
  await form.locator(`[data-testid="sf-costume"][data-costume="${cast.coat}"]`).check();
  await form.locator(`[data-testid="sf-costume"][data-costume="${cast.tunic}"]`).check();
  await form.getByTestId('sf-save').click();
  await expect(page.getByTestId('schedule-form')).toHaveCount(0);
  const fitting = await withOwner(async (sql) => {
    const [e] = await sql<{ id: string; place: string; starts: string; ends: string }[]>`
      select id, place, starts_at::text as starts, ends_at::text as ends from schedule_events where project_id = ${org.projectId}::uuid and kind = 'fitting'`;
    const costumes = await sql<{ costume_id: string }[]>`select costume_id from schedule_event_costumes where event_id = ${e?.id ?? ''}::uuid order by costume_id`;
    return { ...e, costumes: costumes.map((c) => c.costume_id) };
  });
  expect(fitting).toMatchObject({ place: 'Wardrobe room', starts: '10:00:00', ends: '11:30:00', costumes: [cast.coat, cast.tunic].sort() });

  // A shoot day: two scenes picked by key, then put in the day's order.
  await page.getByTestId('schedule-add').click();
  await form.locator('[data-testid="sf-kind"][data-kind="shoot"]').click();
  await form.getByTestId('sf-date').fill('2030-01-10');
  await form.getByTestId('sf-start').fill('07:00');
  // A night shoot (0159): a wrap earlier than the general call is the next day, said so before saving.
  await form.getByTestId('sf-end').fill('02:00');
  await expect(form.getByTestId('sf-next-day')).toHaveText('Ends 02:00 (next day), after midnight.');
  await form.getByTestId('sf-place').pressSequentially('Studio 4');
  await form.getByTestId('sf-scene-picker').click();
  await form.locator(`[data-testid="sf-scene-add"][data-scene="${KEYS[0]}"]`).click();
  await form.locator(`[data-testid="sf-scene-add"][data-scene="${KEYS[1]}"]`).click();
  await expect(form.getByTestId('sf-scene')).toHaveCount(2);
  await form.locator(`[data-testid="sf-scene"][data-scene="${KEYS[1]}"]`).getByTestId('sf-scene-up').click();
  await form.getByTestId('sf-save').click();
  await expect(page.getByTestId('schedule-form')).toHaveCount(0);
  const day = await withOwner(async (sql) => {
    const [e] = await sql<{ id: string }[]>`select id from schedule_events where project_id = ${org.projectId}::uuid and kind = 'shoot'`;
    const scenes = await sql<{ scene_key: string; scene_label: string }[]>`select scene_key, scene_label from schedule_event_scenes where event_id = ${e?.id ?? ''}::uuid order by sort`;
    return { id: e?.id ?? '', scenes };
  });
  expect(day.scenes).toEqual([
    { scene_key: KEYS[1], scene_label: 'INT. WAR ROOM - NIGHT · page 2' },
    { scene_key: KEYS[0], scene_label: 'INT. WAR ROOM - NIGHT · page 1' },
  ]);
  await expect(page.getByTestId('schedule-shoot-days')).toHaveText('1');

  // The list shows both, each by its own row; the month the page opens on is the first upcoming one.
  await page.getByTestId('schedule-view-agenda').click();
  await expect(chip(page, fitting.id ?? '')).toContainText('Fitting · VESNA');
  await expect(chip(page, fitting.id ?? '')).toContainText('Anika Rao');
  await expect(chip(page, day.id).getByTestId('schedule-event-scene')).toHaveCount(2);
  await page.goto('/schedules');
  await pageReady(page);
  await expect(page.getByTestId('schedule-month')).toHaveAttribute('data-month', '2030-01');
  await expect(page.locator('[data-testid="schedule-day"][data-date="2030-01-10"]').getByTestId('schedule-chip')).toHaveCount(1);

  // The character's profile says when her next fitting is; the production's timeline says the first one is scheduled.
  await page.goto(`/characters/${cast.vesna}`);
  await pageReady(page);
  await expect(page.getByTestId('pc-next-fitting')).toHaveAttribute('data-event', fitting.id ?? '');
  await expect(page.getByTestId('pc-next-fitting-when')).toContainText('Wardrobe room');
  await page.goto(`/projects/${org.projectId}`);
  await pageReady(page);
  await expect(page.getByTestId('pc-milestone').filter({ hasText: 'First fitting' })).toContainText('2030-01-06 · scheduled · VESNA');
  await expect(page.getByTestId('pc-project-shoot-days')).toHaveText('1 of 12 planned shoot days scheduled');

  // The call sheet, from the board.
  await page.goto('/schedules');
  await pageReady(page);
  await page.getByTestId('schedule-view-agenda').click();
  await chip(page, day.id).getByTestId('schedule-callsheet').click();
  await expect(page).toHaveURL(new RegExp(`/call-sheets/${day.id}$`));
  await pageReady(page);
  const sheet = page.getByTestId('call-sheet');
  await expect(sheet.getByTestId('call-sheet-wrap')).toHaveText('02:00 (next day)');
  await expect(sheet.getByTestId('call-sheet-scene')).toHaveCount(2);
  await expect(sheet.getByTestId('call-sheet-scene').first()).toHaveAttribute('data-scene', KEYS[1] ?? '');
  await expect(sheet.getByTestId('call-sheet-row')).toHaveCount(3);
  const row = (id: string) => sheet.locator(`[data-testid="call-sheet-row"][data-character="${id}"]`);
  await expect(row(cast.vesna).getByTestId('call-sheet-actor')).toHaveText('Anika Rao');
  await expect(row(cast.vesna).getByTestId('call-sheet-costume')).toContainText('Greatcoat');
  await expect(row(cast.drag).getByTestId('call-sheet-actor')).toHaveText('Ravi Menon (no email)');
  await expect(row(cast.alexei).getByTestId('call-sheet-actor')).toHaveText('No actor linked');
  await expect(row(cast.alexei).getByTestId('call-sheet-costume')).toHaveText('No costume set for these scenes');

  await row(cast.vesna).getByTestId('call-sheet-call').fill('06:15');
  await row(cast.vesna).getByTestId('call-sheet-row-note').pressSequentially('Straight to wardrobe');
  await sheet.getByTestId('call-sheet-notes').pressSequentially('Breakfast from 06:30');
  await sheet.getByTestId('call-sheet-save').click();
  await expect(sheet.getByTestId('call-sheet-message')).toHaveText('Saved.');
  await expect.poll(async () => withOwner((sql) => sql<{ call_time: string; notes: string; sheet_notes: string }[]>`
    select c.call_time::text as call_time, c.notes, s.notes as sheet_notes from call_sheet_calls c join call_sheets s on s.id = c.sheet_id
    where s.event_id = ${day.id}::uuid`)).toEqual([{ call_time: '06:15:00', notes: 'Straight to wardrobe', sheet_notes: 'Breakfast from 06:30' }]);

  await sheet.getByTestId('call-sheet-send').click();
  await expect(sheet.getByTestId('call-sheet-message')).toHaveText('Emailed 1 · not sent 2 (see below for why).');
  await expect(sheet.getByTestId('call-sheet-batch')).toHaveCount(1);
  await expect(sheet.locator('[data-testid="call-sheet-send-row"][data-outcome="no_actor"]')).toContainText('ALEXEI');
  await expect(sheet.locator('[data-testid="call-sheet-send-row"][data-outcome="no_email"]')).toContainText('Ravi Menon');
  await expect(sheet.locator('[data-testid="call-sheet-send-row"][data-outcome="queued"]')).toContainText('anika@cast.test');
  const mail = await withOwner((sql) => sql<{ to_email: string; text_body: string }[]>`
    select to_email, text_body from mail_outbox where org_id = ${org.orgId}::uuid and to_email = 'anika@cast.test'`);
  expect(mail).toHaveLength(1);
  expect(mail[0]?.text_body).toContain('06:15');
  expect(mail[0]?.text_body).toContain('Breakfast from 06:30');

  // Paper: her own call, everyone else's the general call.
  await page.goto(`/call-sheets/${day.id}/print`);
  const paper = page.getByTestId('call-sheet-print');
  await expect(paper.getByTestId('call-sheet-print-wrap')).toHaveText('02:00 (next day)');
  await expect(paper.getByTestId('call-sheet-print-row')).toHaveCount(3);
  await expect(paper.locator(`[data-testid="call-sheet-print-row"][data-character="${cast.vesna}"]`).getByTestId('call-sheet-print-call')).toHaveText('06:15');
  await expect(paper.locator(`[data-testid="call-sheet-print-row"][data-character="${cast.drag}"]`).getByTestId('call-sheet-print-call')).toHaveText('07:00');

  // The list of call sheets says it was sent, and to how many.
  await page.goto('/call-sheets');
  await pageReady(page);
  const listed = page.locator(`[data-testid="call-sheets-row"][data-event="${day.id}"]`);
  await expect(listed.getByTestId('call-sheets-figures')).toContainText('2 scenes · 3 called');
  await expect(listed.getByTestId('call-sheets-sent')).toContainText('1 emailed · 2 not sent');
});

test('the board marks done, cancels and removes; a scene a later draft dropped is shown, never lost', async ({ page, context }) => {
  test.setTimeout(120_000);
  page.on('dialog', (d) => { void d.accept(); });
  const org = await seedOrg('sched-states');
  await useSession(context, org);
  const cast = await seed(org);
  const ids = await withOwner(async (sql) => {
    const [f] = await sql<{ id: string }[]>`insert into schedule_events (org_id, project_id, kind, on_date, starts_at, character_id, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, 'fitting', '2030-02-03', '09:00', ${cast.drag}::uuid, ${org.userId}::uuid) returning id`;
    const [d] = await sql<{ id: string }[]>`insert into schedule_events (org_id, project_id, kind, on_date, starts_at, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, 'shoot', '2030-02-05', '07:00', ${org.userId}::uuid) returning id`;
    await sql`insert into schedule_event_scenes (org_id, project_id, event_id, scene_key, scene_label, sort)
      values (${org.orgId}, ${org.projectId}::uuid, ${d?.id ?? ''}::uuid, ${KEYS[2] ?? ''}, 'Sc 14 · EXT. HARBOUR - DAY', 0),
             (${org.orgId}, ${org.projectId}::uuid, ${d?.id ?? ''}::uuid, ${KEYS[0] ?? ''}, 'INT. WAR ROOM - NIGHT · page 1', 1)`;
    // A re-parse that no longer has the first war-room scene.
    await sql`delete from scenes where fingerprint = ${(KEYS[0] ?? '').slice(2)}`;
    return { fitting: f?.id ?? '', day: d?.id ?? '' };
  });
  await page.goto('/schedules');
  await pageReady(page);
  await page.getByTestId('schedule-view-agenda').click();
  const dropped = chip(page, ids.day).locator(`[data-testid="schedule-event-scene"][data-scene="${KEYS[0]}"]`);
  await expect(dropped).toHaveAttribute('data-resolved', 'false');
  await expect(dropped).toContainText('no longer in the current draft');

  await chip(page, ids.fitting).getByTestId('schedule-done').click();
  await expect(chip(page, ids.fitting)).toHaveAttribute('data-status', 'done');
  await chip(page, ids.day).getByTestId('schedule-cancel').click();
  await expect(chip(page, ids.day)).toHaveAttribute('data-status', 'cancelled');
  await expect.poll(async () => withOwner((sql) => sql<{ kind: string; status: string }[]>`
    select kind, status from schedule_events where project_id = ${org.projectId}::uuid order by kind`)).toEqual([
    { kind: 'fitting', status: 'done' }, { kind: 'shoot', status: 'cancelled' }]);

  // The cancelled day's sheet still shows the dropped scene, and sends nothing.
  await page.goto(`/call-sheets/${ids.day}`);
  await pageReady(page);
  await expect(page.locator(`[data-testid="call-sheet-scene"][data-scene="${KEYS[0]}"]`)).toHaveAttribute('data-resolved', 'false');
  await expect(page.getByTestId('call-sheet-unresolved')).toBeVisible();
  await expect(page.getByTestId('call-sheet-send')).toBeDisabled();

  await page.goto('/schedules');
  await pageReady(page);
  await page.getByTestId('schedule-view-agenda').click();
  await chip(page, ids.day).getByTestId('schedule-remove').click();
  await expect(chip(page, ids.day)).toHaveCount(0);
  await expect.poll(async () => withOwner((sql) => sql`select 1 from schedule_events where id = ${ids.day}::uuid`)).toHaveLength(0);
});
