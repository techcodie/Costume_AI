/**
 * EVERY CHARACTER'S SCRIPT, HELD TO WHAT THE PARSER STORED AT UPLOAD.
 *
 * The page works out, line by line, whose speech each line is. The parser
 * already counted those lines per scene when the script was uploaded and
 * wrote the counts to `scene_characters.line_count`. So the oracle here is
 * the database the parser wrote — read as the owner, independently of the API
 * and the page — and the page has to agree with it:
 *
 *   - the roster: one card per character, with their scene and line totals,
 *     and a timeline the length of the whole draft with a dot on exactly
 *     their scenes, by scene ID
 *   - each character's script: exactly their scenes, by scene ID
 *   - in each scene: exactly `line_count` dialogue lines marked as theirs
 *
 * Counts and identities only. Nothing here matches on script text: a cue
 * repeats by design and a slug repeats whenever a story returns to a place,
 * so a span of script text identifies nothing.
 *
 * `text-vo-os.txt` is the fixture because it has every presence case in five
 * scenes: a character heard only in one scene and seen in others, one heard
 * and never seen anywhere, and an (O.S.) who IS present.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
// The roster key rule, from the parser's browser-safe subpath — the same one the page uses.
import { attributeSpeech, cueIdentity } from '@costume/screenplay-parser/speech';

import type { BodyElement, Scene } from '../lib/api';
import { placesOf } from '../lib/character-grid';
import { cueScript, runsOf, type ScriptLine } from '../lib/character-script';

import {
  OWNER_URL, expectBreakdown, fixturePath, seedOrg, useSession, type Seeded,
} from './fixtures';

const FIXTURE = 'text-vo-os.txt';

async function upload(page: Page, fixture: string): Promise<void> {
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
}

interface Stored {
  scriptId: string;
  /** Every scene the parser stored for this script — the timeline's length. */
  sceneCount: number;
  /** Roster key -> scene id -> what the parser stored for them there. */
  cast: Map<string, Map<string, { lines: number; present: boolean }>>;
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
    const rows = await sql<{
      scene_id: string; normalized: string; line_count: number; physically_present: boolean;
    }[]>`
      select sc.scene_id, c.normalized, sc.line_count, sc.physically_present
      from scene_characters sc
      join scenes s on s.id = sc.scene_id
      join characters c on c.id = sc.character_id
      where s.script_id = ${scriptId}::uuid`;
    const cast = new Map<string, Map<string, { lines: number; present: boolean }>>();
    for (const row of rows) {
      const scenes = cast.get(row.normalized) ?? new Map();
      scenes.set(row.scene_id, { lines: row.line_count, present: row.physically_present });
      cast.set(row.normalized, scenes);
    }
    const [counted] = await sql<{ n: number }[]>`
      select count(*)::int as n from scenes where script_id = ${scriptId}::uuid`;
    return { scriptId, sceneCount: counted?.n ?? -1, cast };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/*
 * THE CUE SCRIPT, ON LINES A READER CAN CHECK BY EYE. Pure — no stack involved.
 * Anonymised corpus vocabulary only.
 */
test.describe('their lines only, as a rule', () => {
  const longSpeech = Array.from({ length: 30 }, (_, i) => `w${i + 1}`);
  const elements: BodyElement[] = [
    { type: 'action', text: 'VESNA waits by the door.' },
    { type: 'character', text: 'DRAGUTIN MILOSAVLJEVIC' },
    { type: 'dialogue', text: longSpeech.slice(0, 15).join(' ') },
    { type: 'dialogue', text: longSpeech.slice(15).join(' ') },
    { type: 'character', text: "VESNA (CONT'D)" },
    { type: 'dialogue', text: 'Not tonight.' },
    { type: 'action', text: 'She goes.' },
    { type: 'character', text: 'DRAGUTIN MILOSAVLJEVIC' },
    { type: 'dialogue', text: 'Then when.' },
  ];
  const speakers = attributeSpeech(elements);
  const lines: ScriptLine[] = elements.map((element, i) => ({ element, speaker: speakers[i] ?? null }));

  test('each speech comes with the end of the one before it, and every cut is marked', () => {
    const entries = cueScript(lines, 'VESNA');
    expect(entries.map((e) => e.kind)).toEqual(['gap', 'cue', 'mine', 'gap']);
    const cue = entries[1];
    if (cue?.kind !== 'cue') throw new Error('the second entry is not the cue');
    expect(cue.name).toBe('DRAGUTIN MILOSAVLJEVIC');
    // The whole speech is 30 words over two printed lines; the cue is its last
    // 24, joined across the wrap, and says it was cut.
    expect(cue.trimmed).toBe(true);
    expect(cue.text).toBe(longSpeech.slice(-24).join(' '));
    const mine = entries[2];
    if (mine?.kind !== 'mine') throw new Error('the third entry is not their speech');
    expect(mine.lines.map((l) => l.element.type)).toEqual(['character', 'dialogue']);
  });

  test('a speech is one marked block, however many printed lines it wraps across', () => {
    const runs = runsOf(lines, (line) => line.speaker === 'DRAGUTIN MILOSAVLJEVIC');
    expect(runs.map((r) => [r.mine, r.items.length])).toEqual([
      [false, 1], [true, 3], [false, 3], [true, 2],
    ]);
  });
});

test.describe('character scripts', () => {
  let org: Seeded;
  let truth: Stored;

  test.beforeEach(async ({ page, context }) => {
    org = await seedOrg('character-script');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, FIXTURE);
    await expectBreakdown(page);
    truth = await stored(org);
    // NON-VACUITY: a fixture that stored no cast would make every loop below
    // true of nothing.
    expect(truth.cast.size, 'the fixture stored no cast at all').toBeGreaterThan(2);
  });

  test('the grid is the parser\'s cast: its totals, and a dot on exactly their scenes', async ({ page }) => {
    await page.goto(`/scene/character?script=${truth.scriptId}`);
    await expect(page.getByTestId('sides-pick')).toBeVisible();
    // Auto-retrying count first: the grid is the first thing read here.
    await expect(page.getByTestId('char-card')).toHaveCount(truth.cast.size);
    expect(truth.sceneCount, 'the fixture stored no scenes').toBeGreaterThan(1);
    let dots = 0;
    for (const [key, scenes] of truth.cast) {
      const card = page.locator(`[data-testid="char-card"][data-key="${key}"]`);
      const lines = [...scenes.values()].reduce((sum, s) => sum + s.lines, 0);
      await expect(card, `${key} is missing from the grid`).toHaveCount(1);
      await expect(card).toHaveAttribute('data-scenes', String(scenes.size));
      await expect(card).toHaveAttribute('data-lines', String(lines));
      // THE TIMELINE IS THE WHOLE DRAFT, whoever the card is for.
      const timeline = card.getByTestId('char-timeline');
      await expect(timeline).toHaveAttribute('data-length', String(truth.sceneCount));
      await expect(timeline.getByTestId('char-dot'), `${key}: one dot per scene with a cue`).toHaveCount(scenes.size);
      for (const sceneId of scenes.keys()) {
        await expect(timeline.locator(`[data-testid="char-dot"][data-scene="${sceneId}"]`), `${key}: no dot on ${sceneId}`)
          .toHaveCount(1);
        dots += 1;
      }
    }
    expect(dots, 'no dot was compared').toBeGreaterThan(0);
  });

  test('a card opens that character, by click and by Enter, and the cards keep the roster order', async ({ page }) => {
    await page.goto(`/scene/character?script=${truth.scriptId}`);
    await expect(page.getByTestId('char-card')).toHaveCount(truth.cast.size);
    // Two characters chosen from the data: the most scenes, and the fewest.
    const bySize = [...truth.cast].sort((a, b) => b[1].size - a[1].size);
    const most = bySize[0]?.[0] ?? '';
    const fewest = bySize[bySize.length - 1]?.[0] ?? '';
    expect(most).not.toBe(fewest);

    // Most scenes first, by default: the first card carries the largest count.
    await expect(page.getByTestId('char-card').first())
      .toHaveAttribute('data-scenes', String(bySize[0]?.[1].size ?? -1));

    await page.locator(`[data-testid="char-card"][data-key="${fewest}"]`).click();
    await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', fewest);
    await expect(page).toHaveURL(new RegExp(`character=${encodeURIComponent(fewest)}`));
    await expect(page.locator(`[data-testid="char-card"][data-key="${fewest}"]`)).toHaveAttribute('aria-pressed', 'true');

    const other = page.locator(`[data-testid="char-card"][data-key="${most}"]`);
    await other.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', most);
    await expect(other).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid="char-card"][aria-pressed="true"]')).toHaveCount(1);
  });

  test('each script holds exactly their scenes, and exactly their lines in each', async ({ page }) => {
    await page.goto(`/scene/character?script=${truth.scriptId}`);
    let checkedLines = 0;
    for (const [key, scenes] of truth.cast) {
      await page.locator(`[data-testid="char-card"][data-key="${key}"]`).click();
      await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);
      // The choice is in the URL, so it can be sent and survives a reload.
      await expect(page).toHaveURL(new RegExp(`character=${encodeURIComponent(key)}`));

      const shown = page.getByTestId('sides-scene');
      await expect(shown, `${key}: wrong number of scenes`).toHaveCount(scenes.size);
      for (const [sceneId, want] of scenes) {
        const scene = page.locator(`[data-testid="sides-scene"][data-scene="${sceneId}"]`);
        await expect(scene, `${key}: scene ${sceneId} is missing`).toHaveCount(1);
        await expect(scene).toHaveAttribute('data-lines', String(want.lines));
        await expect(scene).toHaveAttribute('data-voice-only', want.present ? 'false' : 'true');
        // THE MARKING ITSELF agrees with the stored count — not just the number
        // printed above it.
        await expect(
          scene.locator('[data-element="dialogue"][data-mine="true"]'),
          `${key}: marked dialogue in ${sceneId}`,
        ).toHaveCount(want.lines);
        checkedLines += want.lines;
      }
      // THE APPEARANCE STRIP: every scene of the draft, lit on exactly theirs.
      const strip = page.getByTestId('sides-strip');
      await expect(strip).toHaveAttribute('data-length', String(truth.sceneCount));
      await expect(strip.getByTestId('sides-strip-cell')).toHaveCount(truth.sceneCount);
      await expect(strip.locator('[data-testid="sides-strip-cell"][data-in="true"]')).toHaveCount(scenes.size);
      for (const sceneId of scenes.keys()) {
        await expect(strip.locator(`[data-testid="sides-strip-cell"][data-scene="${sceneId}"]`))
          .toHaveAttribute('data-in', 'true');
      }
    }
    expect(checkedLines, 'no dialogue was checked at all').toBeGreaterThan(0);
  });

  test('places are the headings of the scenes they are SEEN in, and the sentence counts the same', async ({ page }) => {
    await page.goto('/scene');
    const response = await page.request.get(`/api/scripts/${truth.scriptId}/scenes?limit=200`);
    expect(response.ok(), `the scenes could not be read (${response.status()})`).toBe(true);
    const listed = await response.json() as { scenes: Scene[] };
    expect(listed.scenes).toHaveLength(truth.sceneCount);
    const byId = new Map(listed.scenes.map((s) => [s.id, s]));

    let withPlaces = 0;
    for (const [key, at] of truth.cast) {
      // A scene where every cue of theirs is a voice is not a place they are in.
      const seen = [...at].filter(([, w]) => w.present)
        .map(([id]) => byId.get(id)).filter((s): s is Scene => s !== undefined);
      const want = placesOf(seen).length;
      await page.goto(`/scene/character?script=${truth.scriptId}&character=${encodeURIComponent(key)}`);
      await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);
      await expect(page.getByTestId('sides-places'), `${key}: places`).toHaveAttribute('data-count', String(want));
      await expect(page.getByTestId('sides-places-sentence'))
        .toContainText(want === 0 ? 'No heading' : `${want} place${want === 1 ? '' : 's'} in their scenes`);
      if (want > 0) withPlaces += 1;
    }
    expect(withPlaces, 'no character was seen anywhere with a named place').toBeGreaterThan(0);
  });

  test('their lines only: the same lines, and nobody else\'s dialogue', async ({ page }) => {
    // The character with the most stored lines, chosen from the data, not by name.
    const [key, scenes] = [...truth.cast].sort(
      (a, b) => [...b[1].values()].reduce((s, x) => s + x.lines, 0)
        - [...a[1].values()].reduce((s, x) => s + x.lines, 0),
    )[0] ?? ['', new Map()];
    await page.goto(`/scene/character?script=${truth.scriptId}&character=${encodeURIComponent(key)}`);
    await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);

    await page.getByTestId('sides-view-lines').click();
    await expect(page.getByTestId('character-script')).toHaveAttribute('data-view', 'lines');
    for (const [sceneId, want] of scenes as Map<string, { lines: number }>) {
      const scene = page.locator(`[data-testid="sides-scene"][data-scene="${sceneId}"]`);
      await expect(scene.locator('[data-element="dialogue"][data-mine="true"]')).toHaveCount(want.lines);
    }
    // Everyone else's dialogue is gone; what cues each speech is a cue line.
    await expect(page.locator('[data-element="dialogue"][data-mine="false"]')).toHaveCount(0);
  });

  test('a hand-typed name finds the character, and Back after a jump keeps them', async ({ page }) => {
    const [key, scenes] = [...truth.cast].find(([, at]) => at.size > 1) ?? ['', new Map()];
    // Typed by a person, not copied from a link: lower case, read through the cue rule.
    await page.goto(`/scene/character?script=${truth.scriptId}&character=${encodeURIComponent(key.toLowerCase())}`);
    await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);

    // A jump to a scene is a history entry, so Back fires popstate on this page.
    const [sceneId] = [...(scenes as Map<string, unknown>).keys()].slice(-1);
    await page.locator(`[data-testid="sides-jump"][data-scene="${sceneId}"]`).click();
    await expect(page).toHaveURL(new RegExp(`#scene-${sceneId}$`));
    await page.goBack();
    await expect(page).not.toHaveURL(/#scene-/);
    await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);
    await expect(page.getByTestId('sides-not-in-draft')).toHaveCount(0);
  });

  test('says what it cannot see, and refuses a name the draft does not have', async ({ page }) => {
    const [key] = [...truth.cast.keys()];
    await page.goto(`/scene/character?script=${truth.scriptId}&character=${encodeURIComponent(key ?? '')}`);
    // A scene where they appear without speaking has no cue, and the page says so.
    await expect(page.getByTestId('sides-silent-note')).toBeVisible();

    await page.goto(`/scene/character?script=${truth.scriptId}&character=NOBODY-BY-THAT-NAME`);
    await expect(page.getByTestId('sides-not-in-draft')).toBeVisible();
    await expect(page.getByTestId('sides-head')).toHaveCount(0);
  });

  test('costume changes are the costume plot\'s own, scene by scene', async ({ page }) => {
    /*
     * The oracle is the breakdown export — the payload the master sheet and the
     * per-character costume plot print from. The page must number a change the
     * way the plot on the desk beside it does, by the change's KEY.
     */
    await page.goto('/scene');
    const response = await page.request.get(`/api/scripts/${truth.scriptId}/breakdown-export`);
    expect(response.ok(), `the breakdown export could not be read (${response.status()})`).toBe(true);
    const data = await response.json() as {
      scenes: { id: string; costumes: { key: string; character: string; isFirstScene: boolean }[] }[];
    };

    let checked = 0;
    for (const key of truth.cast.keys()) {
      const want = new Map<string, { change: string; starts: boolean }>();
      for (const scene of data.scenes) {
        for (const costume of scene.costumes) {
          if (cueIdentity(costume.character) === key) {
            want.set(scene.id, { change: costume.key, starts: costume.isFirstScene });
          }
        }
      }
      await page.goto(`/scene/character?script=${truth.scriptId}&character=${encodeURIComponent(key)}`);
      await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', key);
      const distinct = new Set([...want.values()].map((w) => w.change)).size;
      await expect(page.getByTestId('sides-changes'))
        .toHaveAttribute('data-state', distinct === 0 ? 'none' : 'counted');
      if (distinct > 0) await expect(page.getByTestId('sides-changes')).toContainText(String(distinct));
      for (const [sceneId, w] of want) {
        const scene = page.locator(`[data-testid="sides-scene"][data-scene="${sceneId}"]`);
        await expect(scene, `${key}: scene ${sceneId}`).toHaveAttribute('data-costume', w.change);
        await expect(scene).toHaveAttribute('data-change-starts', w.starts ? 'true' : 'false');
        checked += 1;
      }
    }
    // NON-VACUITY: a fixture with no derived spans would make the loop above say nothing.
    expect(checked, 'no costume change was compared').toBeGreaterThan(0);
  });

  test('an unnumbered script is labelled with OUR count, marked as ours', async ({ page }) => {
    const [key, scenes] = [...truth.cast][0] ?? ['', new Map()];
    await page.goto(`/scene/character?script=${truth.scriptId}&character=${encodeURIComponent(key)}`);
    const numbers = page.getByTestId('sides-scenes').getByTestId('sides-scene-number');
    // This fixture prints no scene numbers, so every label is a position, and says so.
    await expect(numbers).toHaveCount(scenes.size);
    await expect(
      page.getByTestId('sides-scenes').locator('[data-testid="sides-scene-number"][data-from="printed"]'),
    ).toHaveCount(0);
    for (const label of await numbers.allInnerTexts()) expect(label).toMatch(/^#\d+$/);
  });
});
