/**
 * THE COSTUME FLOW, HELD TO THE PARSER'S CAST AND THE COSTUME PLOT'S NUMBERING.
 *
 * The chart draws three things it does not own: who has a cue in which scene
 * (the parser wrote that to `scene_characters` at upload), which costume each
 * person wears there (the breakdown export, which the printed costume plot
 * also reads), and the story day. So the oracles are those two sources, read
 * independently of the page, and the page must agree with both.
 *
 * Identities and counts only — a scene id, a roster key, a costume key.
 * Nothing here matches on script text: cues repeat by design and sluglines
 * repeat whenever a story goes back to a place.
 *
 * `text-standard.txt` is the fixture because it crosses several story days,
 * so its characters change costume — a fixture where nobody changes would
 * make every assertion about a change true of nothing.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { cueIdentity } from '@costume/screenplay-parser/speech';

import type { Scene } from '../lib/api';
import type { CostumeFacts } from '../lib/character-script';
import { changeWhy, costumeFlow, lightOf, type FlowCell } from '../lib/costume-flow';

import {
  OWNER_URL, expectBreakdown, fixturePath, seedOrg, useSession, type Seeded,
} from './fixtures';

const FIXTURE = 'text-standard.txt';

/* ── the rules of the chart, on scenes a reader can check by eye ─────────── */

/** A scene with these people speaking one line each, in this light. Anonymised corpus names. */
function scene(index: number, cast: { cue: string; voice?: boolean }[], time: string | null): Scene {
  return {
    id: `scene-${index}`, scriptId: 'script', index, displayNumber: null,
    slug: `INT. ROOM ${index} - ${time ?? 'LATER'}`, intExt: 'INT', location: `ROOM ${index}`,
    locationParts: [`ROOM ${index}`], timeOfDay: time, timeOfDayRaw: time, timeOfDayInherited: false,
    pageStart: 1, pageEnd: 1, printedPageStart: null, printedPageEnd: null,
    eighths: 2, eighthsSource: 'estimated', omitted: false, sceneKind: 'standard',
    intercutWith: [], revisionMarked: false, boundaryRuleId: 'test',
    characters: cast.map((c) => ({
      cue: c.cue, speaking: true, physicallyPresent: c.voice !== true,
      extensions: c.voice === true ? ['V.O.'] : [], jointCues: [],
    })),
    body: '',
    bodyElements: cast.flatMap((c) => [
      { type: 'character' as const, text: c.voice === true ? `${c.cue} (V.O.)` : c.cue },
      { type: 'dialogue' as const, text: 'Not tonight.' },
    ]),
    moodTag: null, moodLabel: null, metadata: null,
    fingerprint: `f${index}`, slugFingerprint: `s${index}`, slugOccurrence: 1,
    origin: 'parsed', addedBySeq: null, approvedAt: null, isMerged: false,
    mergedFrom: null, mergedBySeq: null, pageContiguous: null, metadataInvalidated: false,
  };
}

const VESNA = { cue: 'VESNA' };
const DRAGUTIN = { cue: 'DRAGUTIN MILOSAVLJEVIC' };

/** Costume facts for scene index -> person -> [costume key, ordinal, of, starts]. */
function facts(
  days: (number | null)[],
  worn: Record<number, Record<string, [string, number, number, boolean]>>,
): CostumeFacts {
  const scenes: CostumeFacts['scenes'] = {};
  days.forEach((day, i) => {
    const costumes: CostumeFacts['scenes'][string]['costumes'] = {};
    for (const [who, [key, ordinal, ofTotal, startsHere]] of Object.entries(worn[i] ?? {})) {
      costumes[who] = { key, ordinal, ofTotal, startsHere, described: false };
    }
    scenes[`scene-${i}`] = {
      storyDay: day === null ? null : { index: day, day: `Day ${day}`, provenance: 'observed' },
      costumes,
    };
  });
  return { scenes, headingsTimed: { printed: days.length, resolved: days.length, scenes: days.length } };
}

const kinds = (cells: readonly FlowCell[]): string[] => cells.map((c) => (
  c.kind === 'in' ? `in:${c.costume?.key ?? '?'}` : c.kind === 'thread' ? `thread:${c.ordinal}` : '-'
));

test.describe('the costume flow, as a rule', () => {
  const scenes = [
    scene(0, [VESNA, DRAGUTIN], 'DAY'),
    scene(1, [DRAGUTIN], 'DAY'),
    scene(2, [VESNA], 'DUSK'),
    scene(3, [DRAGUTIN], 'NIGHT'),
    scene(4, [VESNA, { cue: 'DRAGUTIN MILOSAVLJEVIC', voice: true }], 'DAY'),
  ];
  const worn = facts([1, 1, 1, 1, 2], {
    0: { VESNA: ['v1', 1, 2, true], 'DRAGUTIN MILOSAVLJEVIC': ['d1', 1, 2, true] },
    1: { 'DRAGUTIN MILOSAVLJEVIC': ['d1', 1, 2, false] },
    2: { VESNA: ['v1', 1, 2, false] },
    3: { 'DRAGUTIN MILOSAVLJEVIC': ['d1', 1, 2, false] },
    4: { VESNA: ['v2', 2, 2, true], 'DRAGUTIN MILOSAVLJEVIC': ['d2', 2, 2, true] },
  });
  const rules = { v2: 'costume.split.time_break.v1', d2: 'costume.split.wardrobe_line.v1' };

  test('a ribbon runs only between two scenes of ONE costume, never across a change', () => {
    const model = costumeFlow(scenes, worn, rules);
    const vesna = model.rows.find((r) => r.key === 'VESNA');
    // v1 at 0 and 2 with no cue at 1: a thread. v2 at 4 is another costume, so
    // the gap at 3 is left empty — a ribbon there would join two costumes.
    expect(kinds(vesna?.cells ?? [])).toEqual(['in:v1', 'thread:1', 'in:v1', '-', 'in:v2']);
    expect(vesna?.costumes).toBe(2);
  });

  test('changes are the costumes that start after the first, in script order, with their rule', () => {
    const model = costumeFlow(scenes, worn, rules);
    expect(model.changes.map((c) => [c.sceneId, c.key, c.ordinal, c.rule])).toEqual([
      // One scene, two changes: in cast order, which puts the most-scenes person first.
      ['scene-4', 'DRAGUTIN MILOSAVLJEVIC', 2, 'costume.split.wardrobe_line.v1'],
      ['scene-4', 'VESNA', 2, 'costume.split.time_break.v1'],
    ]);
    expect(model.costumeCount).toBe(4);
  });

  test('heard, not seen, is marked — a voice needs no costume', () => {
    const model = costumeFlow(scenes, worn, rules);
    const cell = model.rows.find((r) => r.key === 'DRAGUTIN MILOSAVLJEVIC')?.cells[4];
    expect(cell?.kind === 'in' && cell.voiceOnly).toBe(true);
  });

  test('a voice nobody ever sees is not counted as costumes, changes or ribbons', () => {
    const COASTGUARD = { cue: 'COASTGUARD', voice: true };
    const voiced = [
      scene(0, [VESNA, COASTGUARD], 'DAY'),
      scene(1, [VESNA], 'DAY'),
      scene(2, [COASTGUARD], 'NIGHT'),
    ];
    const model = costumeFlow(voiced, facts([1, 1, 1], {
      0: { VESNA: ['v1', 1, 1, true], COASTGUARD: ['c1', 1, 2, true] },
      1: { VESNA: ['v1', 1, 1, false] },
      // The export derives a span for everyone who speaks, so these exist as data.
      2: { COASTGUARD: ['c2', 2, 2, true] },
    }), { c2: 'costume.split.time_break.v1' });
    const row = model.rows.find((r) => r.key === 'COASTGUARD');
    expect(row?.heardOnly).toBe(true);
    expect(model.heardOnly).toBe(1);
    // Only VESNA's one costume is something anybody could be seen in.
    expect(model.costumeCount).toBe(1);
    expect(model.changes).toEqual([]);
    expect(row?.cells.some((c) => c.kind === 'thread')).toBe(false);
    // And somebody heard in ONE scene of many is not heard-only.
    expect(costumeFlow(scenes, worn, rules).heardOnly).toBe(0);
  });

  test('why a costume changes names the two times the rule compared, on THEIR scenes', () => {
    // VESNA is at DUSK, then DAY. The NIGHT between them is somebody else's scene,
    // so the document's neighbour would give the wrong "from".
    const model = costumeFlow(scenes, worn, rules);
    const change = model.changes.find((c) => c.key === 'VESNA');
    expect(change?.movedFrom).toBe('DUSK');
    expect(changeWhy(change ?? { rule: null, movedFrom: null, timeOfDay: null }).short)
      .toBe('DUSK → DAY, assumed');
  });

  test('a reason falls back to the rule\'s own words when the times do not explain it', () => {
    const rule = 'costume.split.time_break.v1';
    // A stated jump can fire the rule between two equal times.
    expect(changeWhy({ rule, movedFrom: 'DAY', timeOfDay: 'DAY' }).short)
      .toBe('time moved on — change assumed');
    expect(changeWhy({ rule, movedFrom: null, timeOfDay: 'DAY' }).short)
      .toBe('time moved on — change assumed');
    // The script saying so is never reported as a time flip, whatever the times did.
    expect(changeWhy({ rule: 'costume.split.wardrobe_line.v1', movedFrom: 'DAY', timeOfDay: 'NIGHT' }).short)
      .toBe('the script says they change');
    expect(changeWhy({ rule: null, movedFrom: 'DAY', timeOfDay: 'NIGHT' }).short).toBe('reason not read');
  });

  test('unread costume facts are UNKNOWN, not "no costumes", and draw no ribbon', () => {
    const model = costumeFlow(scenes, null, null);
    expect(model.costumeCount).toBeNull();
    expect(model.changes).toEqual([]);
    for (const row of model.rows) {
      expect(row.costumes).toBeNull();
      expect(row.cells.some((c) => c.kind === 'thread')).toBe(false);
    }
    // Presence is still the parser's, and still drawn.
    expect(kinds(model.rows.find((r) => r.key === 'VESNA')?.cells ?? []))
      .toEqual(['in:?', '-', 'in:?', '-', 'in:?']);
  });

  test('an unread rule leaves the change drawn and its reason unread', () => {
    const model = costumeFlow(scenes, worn, null);
    expect(model.changes.map((c) => c.rule)).toEqual([null, null]);
  });

  test('story days band consecutive scenes, and a day after a gap is its own band', () => {
    const model = costumeFlow(scenes, facts([1, 1, null, 2, 2], {}), null);
    expect(model.bands.map((b) => [b.index, b.from, b.span])).toEqual([
      [1, 0, 2], [null, 2, 1], [2, 3, 2],
    ]);
  });

  test('light is sorted from the parser\'s own time words, and nothing else is guessed', () => {
    expect(['DAY', 'MORNING', 'NIGHT', 'DUSK', 'MAGIC HOUR', 'CONTINUOUS', null].map(lightOf))
      .toEqual(['day', 'day', 'night', 'twilight', 'twilight', 'unknown', 'unknown']);
  });
});

/* ── the page, against what the parser stored and what the plot prints ──── */

async function upload(page: Page, fixture: string): Promise<void> {
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
}

interface Stored {
  scriptId: string;
  /** Roster key -> scene id -> physically present. */
  cast: Map<string, Map<string, boolean>>;
}

/** What the parser wrote at upload, read as the owner. */
async function stored(org: Seeded): Promise<Stored> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    // BY UNIQUENESS, not by "the newest": this org has had exactly one upload.
    const scripts = await sql<{ id: string }[]>`
      select id from scripts where project_id = ${org.projectId}::uuid`;
    expect(scripts, 'one upload should make exactly one script').toHaveLength(1);
    const scriptId = scripts[0]?.id ?? '';
    const rows = await sql<{ scene_id: string; normalized: string; physically_present: boolean }[]>`
      select sc.scene_id, c.normalized, sc.physically_present
      from scene_characters sc
      join scenes s on s.id = sc.scene_id
      join characters c on c.id = sc.character_id
      where s.script_id = ${scriptId}::uuid`;
    const cast = new Map<string, Map<string, boolean>>();
    for (const row of rows) {
      const scenes = cast.get(row.normalized) ?? new Map<string, boolean>();
      scenes.set(row.scene_id, row.physically_present);
      cast.set(row.normalized, scenes);
    }
    return { scriptId, cast };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

interface Exported {
  scenes: {
    id: string;
    storyDay: { index: number } | null;
    costumes: { key: string; character: string; ordinal: number; isFirstScene: boolean }[];
  }[];
}

test.describe('costume flow', () => {
  let org: Seeded;
  let truth: Stored;

  test.beforeEach(async ({ page, context }) => {
    org = await seedOrg('costume-flow');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, FIXTURE);
    await expectBreakdown(page);
    truth = await stored(org);
    // NON-VACUITY: a fixture that stored no cast makes every loop below true of nothing.
    expect(truth.cast.size, 'the fixture stored no cast at all').toBeGreaterThan(2);
  });

  async function exported(page: Page): Promise<Exported> {
    const response = await page.request.get(`/api/scripts/${truth.scriptId}/breakdown-export`);
    expect(response.ok(), `the breakdown export could not be read (${response.status()})`).toBe(true);
    return await response.json() as Exported;
  }

  test('one row per speaking character, and a filled cell for exactly their scenes', async ({ page }) => {
    await page.goto(`/scene/flow?script=${truth.scriptId}`);
    // Auto-retrying count first: the rows are the first thing read here.
    await expect(page.getByTestId('flow-row')).toHaveCount(truth.cast.size);
    let checked = 0;
    for (const [key, scenes] of truth.cast) {
      const cells = page.locator(`[data-testid="flow-cell"][data-key="${key}"]`);
      await expect(cells, `${key}: wrong number of filled cells`).toHaveCount(scenes.size);
      for (const [sceneId, present] of scenes) {
        const cell = page.locator(`[data-testid="flow-cell"][data-key="${key}"][data-scene="${sceneId}"]`);
        await expect(cell, `${key}: no cell in ${sceneId}`).toHaveCount(1);
        await expect(cell).toHaveAttribute('data-voice', present ? 'false' : 'true');
        checked += 1;
      }
    }
    expect(checked, 'no cell was compared').toBeGreaterThan(0);
    // An empty cell is said to mean "no cue", not "not there".
    await expect(page.getByTestId('flow-silent-note')).toContainText(/not detected/);
  });

  test('every costume number is the costume plot\'s own, by its key', async ({ page }) => {
    const data = await exported(page);
    await page.goto(`/scene/flow?script=${truth.scriptId}`);
    await expect(page.getByTestId('flow-row')).toHaveCount(truth.cast.size);
    let checked = 0;
    let starts = 0;
    const keys = new Set<string>();
    for (const scene of data.scenes) {
      for (const costume of scene.costumes) {
        const who = cueIdentity(costume.character);
        if (who === null) continue;
        const cell = page.locator(`[data-testid="flow-cell"][data-key="${who}"][data-scene="${scene.id}"]`);
        await expect(cell, `${who} in ${scene.id}`).toHaveAttribute('data-costume', costume.key);
        await expect(cell).toHaveAttribute('data-ordinal', String(costume.ordinal));
        // Somebody never seen has no costume to change — the next test is theirs.
        const seen = [...(truth.cast.get(who)?.values() ?? [])].some((present) => present);
        const begins = seen && costume.isFirstScene && costume.ordinal > 1;
        await expect(cell).toHaveAttribute('data-starts', begins ? 'true' : 'false');
        if (begins) starts += 1;
        if (seen) keys.add(costume.key);
        checked += 1;
      }
    }
    // NON-VACUITY, twice: costumes were compared, and at least one CHANGE was —
    // the fixture was chosen because its characters cross story days.
    expect(checked, 'no costume was compared').toBeGreaterThan(0);
    expect(starts, 'the fixture produced no costume change to compare').toBeGreaterThan(0);
    // Anchored: "contains 2" would be satisfied by 29.
    await expect(page.getByTestId('flow-costume-count')).toHaveText(new RegExp(`^\\s*${keys.size}\\D`));
    await expect(page.getByTestId('flow-change-count')).toHaveText(String(starts));
    // The running order lists one line per change, under the scene it happens in.
    await expect(page.getByTestId('flow-changes').locator('.costume-flow__change-who > li'))
      .toHaveCount(starts);
  });

  test('the story-day bands are the export\'s days', async ({ page }) => {
    const data = await exported(page);
    const days = new Set(
      data.scenes.map((s) => s.storyDay?.index).filter((d): d is number => d !== undefined),
    );
    expect(days.size, 'the fixture has no story day to band').toBeGreaterThan(1);
    await page.goto(`/scene/flow?script=${truth.scriptId}`);
    await expect(page.getByTestId('flow-row')).toHaveCount(truth.cast.size);
    const shown = new Set(
      (await page.getByTestId('flow-day').evaluateAll(
        (bands) => bands.map((b) => b.getAttribute('data-day') ?? ''),
      )).filter((d) => d !== '').map(Number),
    );
    expect([...shown].sort()).toEqual([...days].sort());
    // Every scene is a column, in the order the scenes listing gives them.
    await expect(page.getByTestId('flow-scene')).toHaveCount(data.scenes.length);
  });

  test('a cell opens Scene Studio at that scene, narrowed to that character', async ({ page }) => {
    // The person in the most scenes, and their LAST scene — chosen from the data.
    const [key, scenes] = [...truth.cast].sort((a, b) => b[1].size - a[1].size)[0] ?? ['', new Map()];
    const sceneId = [...(scenes as Map<string, boolean>).keys()].slice(-1)[0] ?? '';
    await page.goto(`/scene/flow?script=${truth.scriptId}`);
    const cell = page.locator(`[data-testid="flow-cell"][data-key="${key}"][data-scene="${sceneId}"]`);
    await cell.hover();
    // The hover card spells the cell out before anybody clicks.
    await expect(page.getByTestId('flow-card')).toBeVisible();
    await cell.click();
    await expect(page).toHaveURL(/\/scene\?/);
    await expect(page.getByTestId('scene-workspace')).toHaveAttribute('data-scene-id', sceneId);
    await expect(page.getByTestId('cast-filter')).toHaveAttribute('data-selected', key);
  });

  test('the three views link to each other, carrying the draft', async ({ page }) => {
    await page.goto(`/scene?script=${truth.scriptId}`);
    const tab = (name: string) => page.locator(`[data-testid="scene-tab"][data-tab="${name}"]`);
    await expect(tab('sheet')).toHaveAttribute('aria-current', 'page');

    await tab('flow').click();
    await expect(page).toHaveURL(new RegExp(`/scene/flow\\?script=${truth.scriptId}`));
    await expect(page.getByTestId('costume-flow')).toBeVisible();
    await expect(tab('flow')).toHaveAttribute('aria-current', 'page');

    await tab('scripts').click();
    await expect(page).toHaveURL(new RegExp(`/scene/character\\?script=${truth.scriptId}`));
    await expect(page.getByTestId('character-script')).toBeVisible();

    await tab('sheet').click();
    await expect(page).toHaveURL(new RegExp(`/scene\\?script=${truth.scriptId}`));
    await expect(page.getByTestId('scene-strip')).toBeVisible();
  });
});

test.describe('costume flow, on a script with a voice nobody sees', () => {
  test('that row draws no costume, and the count says who was left out', async ({ page, context }) => {
    /*
     * `text-vo-os.txt` has one character heard and never seen anywhere, one heard
     * in a scene and seen in others, and an (O.S.) who IS present.
     */
    const org = await seedOrg('costume-flow-voice');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, 'text-vo-os.txt');
    await expectBreakdown(page);
    const truth = await stored(org);

    const heard = [...truth.cast].filter(([, scenes]) => ![...scenes.values()].some((present) => present));
    const mixed = [...truth.cast].filter(([, scenes]) => {
      const values = [...scenes.values()];
      return values.includes(true) && values.includes(false);
    });
    // NON-VACUITY: the fixture is here for these two shapes.
    expect(heard.length, 'the fixture has nobody who is only ever heard').toBeGreaterThan(0);
    expect(mixed.length, 'the fixture has nobody heard in some scenes and seen in others').toBeGreaterThan(0);

    await page.goto(`/scene/flow?script=${truth.scriptId}`);
    await expect(page.getByTestId('flow-row')).toHaveCount(truth.cast.size);
    await expect(page.getByTestId('flow-heard-only')).toContainText(String(heard.length));

    for (const [key, scenes] of heard) {
      await expect(page.locator(`[data-testid="flow-row"][data-key="${key}"]`))
        .toHaveAttribute('data-heard-only', 'true');
      const cells = page.locator(`[data-testid="flow-cell"][data-key="${key}"]`);
      await expect(cells).toHaveCount(scenes.size);
      // Nothing numbered, nothing marked as a change, and not in the running order.
      await expect(cells.filter({ hasText: /\d/ })).toHaveCount(0);
      await expect(page.locator(`[data-testid="flow-cell"][data-key="${key}"][data-starts="true"]`)).toHaveCount(0);
      await expect(page.locator(`[data-testid="flow-changes"] a[href*="character=${encodeURIComponent(key)}"]`)).toHaveCount(0);
    }
    // Heard in one scene of many: hollow THERE, and still numbered, because the
    // costume carries on around it.
    for (const [key, scenes] of mixed) {
      const heardIn = [...scenes].find(([, present]) => !present)?.[0] ?? '';
      const cell = page.locator(`[data-testid="flow-cell"][data-key="${key}"][data-scene="${heardIn}"]`);
      await expect(cell).toHaveAttribute('data-voice', 'true');
      await expect(cell).toHaveText(/\d/);
      await expect(page.locator(`[data-testid="flow-row"][data-key="${key}"]`))
        .toHaveAttribute('data-heard-only', 'false');
    }
  });
});
