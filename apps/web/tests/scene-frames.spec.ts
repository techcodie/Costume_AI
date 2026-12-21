/**
 * ══ SCENE STUDIO DRAWS EVERY SCENE AS A FRAME, AND NO FRAME BREAKS ══
 * (sir, December 2026: "the output is required in frames … the whole output
 * still comes out broken")
 *
 * Sir's Scene Studio draws a breakdown as a filmstrip of scene frames — a
 * picture band coloured by time of day, the scene's number large in it, the
 * cast as initial circles, a caption — with arrows either side and the chosen
 * scene large underneath. components/SceneCard.tsx and SceneStrip.tsx draw it
 * from lib/scene-frame.ts; this spec holds the layout to it on the data that
 * breaks layouts:
 *
 *   - 64 scenes, so the strip virtualises and the arrows have somewhere to go;
 *   - a 71-character heading, and one with a 40-character unbroken word;
 *   - a crowd: fourteen people on screen who speak, and one voice;
 *   - two scenes nobody speaks in;
 *   - a Devanagari heading, cue and line of dialogue;
 *   - a scene with no number in a script that numbers the rest;
 *   - a scene with no length recorded;
 *   - a cue sixty-two characters long;
 *   - a heading whose time the parser will not resolve (a bare LATER);
 *   - a series heading that prints its story day and nothing else.
 *
 * And sir's "Find a scene or character" box over the same 64, his "+" and "⇄"
 * between the frames, his Undo and Redo, and the sheet on paper: every frame,
 * none cut across a page, and nothing else of the page printed.
 *
 * Seeded straight into Postgres the way fixtures.ts seedWarnedScript does,
 * then read through the real API by the real page. Every word is invented:
 * the anonymised corpus's names and placeholder places, nothing from a script.
 *
 * At 1440, 1280, 1024 and 390 pixels wide: the page never scrolls sideways,
 * every one of the 64 frames reaches the strip, and nothing in a frame runs
 * past its edge or out of its bottom.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { LAYOUT } from '../lib/tokens';
import {
  OWNER_URL, expectBreakdown, pageReady, seedOrg, useSession, type Seeded,
} from './fixtures';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/*
 * THE PARSER VERSION NOW RUNNING, read from its source rather than written
 * here: a seeded row with any other version is "stale" (an exact string
 * comparison, apps/api/src/reparse.ts) and would draw a re-parse banner above
 * the frames, which is not the page this spec is about. Read as text because
 * a spec may not import the parser (one-parse-path.spec.ts).
 */
const PARSER_VERSION = ((): string => {
  const source = readFileSync(path.join(HERE, '../../../packages/screenplay-parser/src/parse.ts'), 'utf8');
  const found = /PARSER_VERSION\s*=\s*'([^']+)'/.exec(source)?.[1];
  if (found === undefined) throw new Error('PARSER_VERSION not found in the parser source, so the stale check cannot be matched');
  return found;
})();

const SCENES = 64;
/** The strip's stride with no column between frames: merge mode and a narrowed sheet. */
const PLAIN_STRIDE = LAYOUT.cardWidth + LAYOUT.cardGap;

const LONG_PLACE = ['NORTH WING OF THE OLD PUMP STATION', 'GALLERY ABOVE THE PUMPS'];
const LONG_HEADING = `INT. ${LONG_PLACE.join(' - ')} - DAY`;
const UNBROKEN = 'LONGWORD'.repeat(5);
const DEVA_PLACE = 'पुराना घर';
const DEVA_HEADING = `आंतरिक. ${DEVA_PLACE} - रात`;
const DEVA_CUE = 'क्षमा';
const LONG_CUE = 'THE SECOND WATCHMAN STANDING AT THE NORTH GATE OF THE OLD YARD';

/* Which seeded scene carries which hard case, by its place in the seeded script. */
const AT = {
  long: 2, unbroken: 3, crowd: 5, silentA: 6, silentB: 7, deva: 8, unnumbered: 9, noLength: 11, longCue: 12, later: 13,
  series: 14,
} as const;
const CROWD = Array.from({ length: 14 }, (_, i) => `GUEST ${String.fromCharCode(65 + i)}`);

const hex32 = (seed: string): string => createHash('sha256').update(seed).digest('hex').slice(0, 32);

const SIDES = ['INT', 'EXT', null] as const;
const TIMES = ['DAY', 'NIGHT', 'DUSK', null] as const;

/**
 * One seeded heading and what a parse of it holds: the side, the place, the
 * time as resolved and as printed. Kept consistent with each other, so the
 * page is shown rows a parse could have written.
 */
interface SeedHeading { side: string | null; place: string[]; time: string | null; printed: string | null; slug: string }
function headingAt(i: number): SeedHeading {
  if (i === AT.long) return { side: 'INT', place: LONG_PLACE, time: 'DAY', printed: 'DAY', slug: LONG_HEADING };
  if (i === AT.unbroken) return { side: 'EXT', place: [UNBROKEN], time: 'NIGHT', printed: 'NIGHT', slug: `EXT. ${UNBROKEN} - NIGHT` };
  // The parser reads neither side nor time from this heading.
  if (i === AT.deva) return { side: null, place: [DEVA_PLACE], time: null, printed: null, slug: DEVA_HEADING };
  // A series heading: the story day, then the place. No side, no time.
  if (i === AT.series) return { side: null, place: ['OLD MILL'], time: null, printed: null, slug: 'DAY 2 OLD MILL' };
  const side = SIDES[i % SIDES.length] ?? null;
  // A bare LATER is printed and never resolved: it can cross a time boundary.
  const printed = i === AT.later ? 'LATER' : TIMES[i % TIMES.length] ?? null;
  const time = printed === 'LATER' ? null : printed;
  const slug = `${side === null ? '' : `${side}. `}ROOM ${i + 1}${printed === null ? '' : ` - ${printed}`}`;
  return { side, place: [`ROOM ${i + 1}`], time, printed, slug };
}

interface Stress { scriptId: string; emptyScriptId: string; ids: string[] }

/** One script of 64 scenes, and one the parser found no scene in. */
async function seedStress(org: Seeded): Promise<Stress> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const profile = {
    style: 'intext', confidence: 0.97, hasSceneNumbers: true, isShootingScript: false,
    candidateCounts: { intext: SCENES, custom: 1, numbered: 0, scene_keyword: 0, none: 0 },
  };
  try {
    const script = async (filename: string, sceneCount: number, pages: number): Promise<string> => {
      const [row] = await sql<{ id: string }[]>`
        insert into scripts (
          org_id, project_id, filename, sha256, source_format, parser_version,
          page_count, scene_count, parse_profile, warnings, status
        ) values (
          ${org.orgId}::uuid, ${org.projectId}::uuid, ${filename},
          ${createHash('sha256').update(`${filename}-${org.projectId}`).digest('hex')},
          'fountain', ${PARSER_VERSION}, ${pages}, ${sceneCount},
          ${sql.json(profile as never)}, ${sql.json([] as never)}, 'ready'
        ) returning id`;
      if (row === undefined) throw new Error(`the script ${filename} was not inserted`);
      return row.id;
    };
    const scriptId = await script('frames-stress.fountain', SCENES, 40);
    const emptyScriptId = await script('frames-empty.fountain', 0, 1);

    /* The cast, one row per person. */
    const person = new Map<string, string>();
    for (const name of ['VESNA', 'DRAGUTIN MILOSAVLJEVIC', 'NARRATOR', DEVA_CUE, LONG_CUE, ...CROWD]) {
      const [row] = await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${name}, ${name}, 1, 1) returning id`;
      if (row === undefined) throw new Error(`the character ${name} was not inserted`);
      person.set(name, row.id);
    }

    const ids: string[] = [];
    for (let i = 0; i < SCENES; i += 1) {
      const heading = headingAt(i);
      const speakers: { cue: string; present: boolean }[] = i === AT.crowd
        ? [...CROWD.map((cue) => ({ cue, present: true })), { cue: 'NARRATOR', present: false }]
        : i === AT.silentA || i === AT.silentB ? []
          : i === AT.deva ? [{ cue: DEVA_CUE, present: true }]
            : i === AT.longCue ? [{ cue: LONG_CUE, present: true }, { cue: 'VESNA', present: true }]
              : [{ cue: 'VESNA', present: true }, { cue: 'DRAGUTIN MILOSAVLJEVIC', present: true }];
      const elements = [
        { type: 'action', text: i === AT.deva ? 'कमरे में अँधेरा है।' : `The room is cold. Door ${i + 1} is open.` },
        ...speakers.flatMap((s) => [
          { type: 'character', text: s.cue },
          { type: 'dialogue', text: i === AT.deva ? 'दरवाज़ा बंद करो।' : `Line ${i + 1}.` },
        ]),
      ];
      const lengthKnown = i !== AT.noLength;
      const [row] = await sql<{ id: string }[]>`
        insert into scenes (
          org_id, project_id, script_id, scene_index, order_key, display_number,
          fingerprint, slug_fingerprint, slug_occurrence, slug, int_ext, location_parts,
          time_of_day, time_of_day_raw, body, body_elements, boundary_rule_id, eighths, eighths_source,
          page_start, page_end
        ) values (
          ${org.orgId}::uuid, ${org.projectId}::uuid, ${scriptId}::uuid, ${i}, ${(i + 1) * 1000},
          ${i === AT.unnumbered ? null : `${i + 1}`},
          ${hex32(`frames-${scriptId}-${i}`)}, ${hex32(`frames-slug-${scriptId}-${i}`)}, 0, ${heading.slug},
          ${heading.side}, ${sql.array(heading.place)},
          ${heading.time}, ${heading.printed},
          ${elements.map((e) => e.text).join('\n')}, ${sql.json(elements as never)},
          ${i === AT.deva ? 'slug.custom.v1' : 'slug.intext.v1'},
          ${lengthKnown ? 3 + (i % 9) : null}, ${lengthKnown ? (i % 2 === 0 ? 'measured' : 'estimated') : null},
          ${1 + Math.floor(i / 2)}, ${1 + Math.floor(i / 2)}
        ) returning id`;
      if (row === undefined) throw new Error(`scene ${i} was not inserted`);
      ids.push(row.id);
      for (const s of speakers) {
        const characterId = person.get(s.cue);
        if (characterId === undefined) throw new Error(`no character row for ${s.cue}`);
        await sql`
          insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, extensions, line_count)
          values (${org.orgId}::uuid, ${row.id}::uuid, ${characterId}::uuid, ${s.cue}, true, ${s.present},
                  ${sql.array(s.present ? [] : ['V.O.'])}::text[], 1)`;
      }
    }
    return { scriptId, emptyScriptId, ids };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** A frame, found by its scene id — never by its place in the strip. */
const frame = (page: Page, id: string) => page.locator(`[data-testid="scene-card"][data-scene-id="${id}"]`);

/**
 * Bring a frame into the strip's rendered window, then wait for it by id. The
 * strip renders only the frames near its scroll position, so a frame far down
 * the script is not in the DOM until the strip is scrolled to it. Its place in
 * the SEEDED list (which this spec wrote in script order) says where to scroll;
 * the frame itself is then found by id.
 *
 * The stride is read from the strip as it is NOW: sir's column between frames
 * widens it, and merge mode and a narrowed sheet draw no column.
 */
async function reach(page: Page, ids: string[], id: string): Promise<void> {
  const at = ids.indexOf(id);
  expect(at, `${id} is one of the seeded scenes`).toBeGreaterThanOrEqual(0);
  await page.getByTestId('scene-strip').evaluate((el, index) => {
    const stride = Number(el.getAttribute('data-stride'));
    if (!(stride > 0)) throw new Error(`the strip states no stride (data-stride="${el.getAttribute('data-stride') ?? ''}")`);
    el.scrollLeft = Math.max(0, index * stride - 40);
  }, at);
  await expect(frame(page, id)).toBeVisible();
}

/**
 * What in a frame runs past its own box: every block that can carry a long
 * word or name, sideways, and the caption, downwards. A clipped box still
 * reports the width of what it clipped, so this sees text that was CUT, not
 * only text that escaped. Empty means nothing did.
 */
async function overflowsIn(page: Page, id: string): Promise<string[]> {
  return frame(page, id).evaluate((el) => {
    const out: string[] = [];
    const sideways = [
      el,
      ...el.querySelectorAll('.scene-frame__caption, .scene-frame__label, .scene-card__slug, .scene-card__facts dd, .scene-card__cast, .scene-frame__chip, .scene-card__actions, .scene-card__check'),
    ];
    for (const node of sideways) {
      if (node.scrollWidth > node.clientWidth + 1) out.push(`${node.className} is ${node.scrollWidth}px wide in ${node.clientWidth}px`);
    }
    const caption = el.querySelector('.scene-frame__caption');
    if (caption === null) out.push('the frame has no caption');
    else if (caption.scrollHeight > caption.clientHeight + 1) {
      out.push(`the caption needs ${caption.scrollHeight}px in ${caption.clientHeight}px`);
    }
    return out;
  });
}

test.describe('scene frames hold on data that breaks layouts', () => {
  let org: Seeded;
  let seeded: Stress;

  test.beforeEach(async ({ context }) => {
    org = await seedOrg('scene-frames');
    seeded = await seedStress(org);
    await useSession(context, org);
  });

  async function open(page: Page, width: number, height = 900): Promise<void> {
    await page.setViewportSize({ width, height });
    // The scene's reading view, "Full script & breakdown" (sir's ss-14): the panel these tests read.
    await page.goto(`/scene?script=${seeded.scriptId}&view=script`);
    await pageReady(page);
    await expectBreakdown(page);
    // Every scene the parser counted, and the strip agrees with the count.
    await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES));
  }

  for (const width of [1440, 1280, 1024, 390]) {
    test(`at ${width}px every frame reaches the strip and nothing in one runs past its edge`, async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, width);
      expect(seeded.ids, 'the seed wrote every scene').toHaveLength(SCENES);

      // The page itself never scrolls sideways.
      await expect.poll(() => page.evaluate(() => {
        const doc = document.documentElement;
        return doc.scrollWidth - doc.clientWidth;
      }), { message: 'the page scrolls sideways' }).toBeLessThanOrEqual(1);

      // ALL 64, one by one and by id: a frame that never renders would pass a check over the rendered ones.
      for (const id of seeded.ids) {
        await reach(page, seeded.ids, id);
        await expect.poll(() => overflowsIn(page, id), { message: `frame ${id} overflows` }).toEqual([]);
      }
    });
  }

  test('the first frame starts on the first screen, with its selection ring inside the strip', async ({ page }) => {
    await open(page, 1440, 900);
    const first = seeded.ids[0] ?? '';
    const card = frame(page, first);
    await expect(card).toBeVisible();
    // Sir's strip head: the scenes and the places they are set in — every seeded heading names its own place.
    await expect(page.getByTestId('location-count')).toHaveText(`${SCENES} locations`);
    // The first scene is selected when a breakdown lands.
    await expect(card).toHaveClass(/is-selected/);
    await expect(card.locator('.scene-frame__pic')).toHaveAttribute('aria-current', 'true');

    const boxes = async () => {
      const [c, s, a] = await Promise.all([
        card.boundingBox(), page.getByTestId('scene-strip').boundingBox(), page.getByTestId('about-breakdown').boundingBox(),
      ]);
      return c === null || s === null || a === null ? null : { card: c, strip: s, about: a };
    };
    await expect.poll(boxes).not.toBeNull();
    const at = await boxes();
    // -1 when a box is missing: below every bound asserted here, so a failed read fails.
    const cardTop = at?.card.y ?? -1;
    // A 2px ring needs 2px of strip around the frame; the frames sit 8px in.
    expect(cardTop - (at?.strip.y ?? Number.POSITIVE_INFINITY)).toBeGreaterThanOrEqual(2);
    expect((at?.card.x ?? -1) - (at?.strip.x ?? Number.POSITIVE_INFINITY)).toBeGreaterThanOrEqual(2);
    // Frames first: the strip starts on the first screen at 1440x900.
    expect(cardTop).toBeGreaterThanOrEqual(0);
    expect(cardTop).toBeLessThan(900);
    // And the draft details sit under the scene, not above the frames.
    expect(at?.about.y ?? -1).toBeGreaterThan(cardTop);
  });

  test('the arrows page the strip and say when there is nowhere further', async ({ page }) => {
    await open(page, 1280);
    const strip = page.getByTestId('scene-strip');
    await expect(page.getByTestId('strip-prev')).toBeDisabled();
    await expect(page.getByTestId('strip-next')).toBeEnabled();

    await page.getByTestId('strip-next').click();
    await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(page.getByTestId('strip-prev')).toBeEnabled();

    await strip.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect(page.getByTestId('strip-next')).toBeDisabled();
    // The last scene's frame is there at the end.
    await expect(frame(page, seeded.ids[SCENES - 1] ?? '')).toBeVisible();
  });

  test('a frame is reached by keyboard, opens with Enter, and focus follows the arrow keys', async ({ page }) => {
    await open(page, 1280);
    const target = seeded.ids[4] ?? '';
    await reach(page, seeded.ids, target);
    const band = frame(page, target).locator('.scene-frame__pic');
    await band.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', target);

    // Arrow right: the next scene opens, and focus moves to ITS frame rather than falling to the page.
    await band.focus();
    await page.keyboard.press('ArrowRight');
    const next = seeded.ids[5] ?? '';
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', next);
    // The FRAME holding focus, not any element with a scene id: the panel carries one too.
    await expect.poll(() => page.evaluate(
      () => document.activeElement?.closest('[data-testid="scene-card"]')?.getAttribute('data-scene-id') ?? null,
    )).toBe(next);
  });

  test('Previous and Next in the panel move by scene id, and stop at the ends', async ({ page }) => {
    await open(page, 1280);
    const panel = page.getByTestId('scene-panel');
    await expect(panel).toHaveAttribute('data-scene-id', seeded.ids[0] ?? '');
    await expect(page.getByTestId('panel-prev')).toBeDisabled();

    await page.getByTestId('panel-next').click();
    await expect(panel).toHaveAttribute('data-scene-id', seeded.ids[1] ?? '');
    await page.getByTestId('panel-next').click();
    await expect(panel).toHaveAttribute('data-scene-id', seeded.ids[2] ?? '');
    await page.getByTestId('panel-prev').click();
    await expect(panel).toHaveAttribute('data-scene-id', seeded.ids[1] ?? '');
    // The accessible name names the target the way its frame does: the printed number, not a position.
    await expect(page.getByTestId('panel-next')).toHaveAttribute('aria-label', 'Next: scene 3');
    // No "x of y" in the panel's head: a position read beside a scene number reads as one.
    await expect(panel.locator('.panel-scene__head')).not.toContainText(/\b\d+ of \d+\b/);

    // And Next stops at the last scene.
    const last = seeded.ids[SCENES - 1] ?? '';
    await reach(page, seeded.ids, last);
    await frame(page, last).getByTestId('scene-slug').click();
    await expect(panel).toHaveAttribute('data-scene-id', last);
    await expect(page.getByTestId('panel-next')).toBeDisabled();
  });

  test('a crowd shows four faces and a count; a silent scene says so', async ({ page }) => {
    await open(page, 1280);
    const crowd = seeded.ids[AT.crowd] ?? '';
    await reach(page, seeded.ids, crowd);
    await expect(frame(page, crowd).locator('.scene-frame__av:not(.is-more)')).toHaveCount(4);
    await expect(frame(page, crowd).locator('.scene-frame__av.is-more')).toHaveText('+10');
    await expect(frame(page, crowd).getByTestId('scene-cast-count')).toHaveText('15 speaking in all');
    // The voice is counted among who speaks and is never drawn as a face.
    await expect(frame(page, crowd).getByTestId('voice-only')).toHaveCount(1);

    for (const silent of [seeded.ids[AT.silentA] ?? '', seeded.ids[AT.silentB] ?? '']) {
      await reach(page, seeded.ids, silent);
      await expect(frame(page, silent).getByTestId('scene-cast')).toHaveText('no speaking cast');
      await expect(frame(page, silent).locator('.scene-frame__av')).toHaveCount(0);
    }
  });

  test('Devanagari keeps its own spacing, and a long heading is whole in the panel', async ({ page }) => {
    await open(page, 1280);
    expect(LONG_HEADING.length, 'the long heading is longer than a frame shows').toBeGreaterThan(60);

    const deva = seeded.ids[AT.deva] ?? '';
    await reach(page, seeded.ids, deva);
    const slug = frame(page, deva).getByTestId('scene-slug');
    await expect(slug).toHaveAttribute('data-script', 'deva');
    // Chromium reads a letter-spacing of 0 back as "normal"; the -0.2px the card slug has elsewhere still fails.
    await expect(slug).toHaveCSS('letter-spacing', /^(0px|normal)$/);
    await expect(slug).toHaveText(DEVA_HEADING);
    // No time was parsed for it, so its band is the plain one — never a guessed colour.
    await expect(frame(page, deva)).toHaveAttribute('data-tone', 'unknown');

    const long = seeded.ids[AT.long] ?? '';
    await reach(page, seeded.ids, long);
    await frame(page, long).getByTestId('scene-slug').click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', long);
    await expect(page.getByTestId('panel-slug')).toHaveText(LONG_HEADING);
  });

  test('a missing length and a missing number are said, the same way on the frame and in the panel', async ({ page }) => {
    await open(page, 1280);
    const noLength = seeded.ids[AT.noLength] ?? '';
    await reach(page, seeded.ids, noLength);
    await expect(frame(page, noLength).getByTestId('scene-eighths')).toHaveText('length not recorded');
    await frame(page, noLength).getByTestId('scene-slug').click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', noLength);
    await expect(page.getByTestId('panel-eighths-absent')).toHaveText('length not recorded');

    const unnumbered = seeded.ids[AT.unnumbered] ?? '';
    await reach(page, seeded.ids, unnumbered);
    await expect(frame(page, unnumbered).getByTestId('scene-number')).toHaveText('no number');
    await frame(page, unnumbered).getByTestId('scene-slug').click();
    await expect(page.getByTestId('panel-number')).toHaveText('no number');

    // The merge checkbox's accessible name carries the label as the frame shows it.
    await page.getByTestId('merge-start').click();
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-stride', String(PLAIN_STRIDE));
    await reach(page, seeded.ids, unnumbered);
    await expect(frame(page, unnumbered).getByRole('checkbox')).toHaveAttribute('aria-label', 'Include in merge: scene with no number');
    await page.getByTestId('merge-cancel').click();
    await expect(page.getByTestId('merge-check')).toHaveCount(0);
  });

  test('in merge mode a refused frame still fits: the tick and its reason stay inside the caption', async ({ page }) => {
    await open(page, 1280);
    await page.getByTestId('merge-start').click();
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-stride', String(PLAIN_STRIDE));
    // Tick the first scene: every scene not next to it is refused, and says why.
    const first = seeded.ids[0] ?? '';
    await reach(page, seeded.ids, first);
    await frame(page, first).getByRole('checkbox').check();
    await expect(frame(page, first)).toHaveAttribute('data-checked', 'true');
    for (const id of [AT.long, AT.unbroken, AT.crowd, AT.deva, AT.longCue].map((at) => seeded.ids[at] ?? '')) {
      await reach(page, seeded.ids, id);
      await expect(frame(page, id).getByTestId('merge-blocked')).toBeVisible();
      await expect.poll(() => overflowsIn(page, id), { message: `frame ${id} overflows in merge mode` }).toEqual([]);
    }
    await page.getByTestId('merge-cancel').click();
    await expect(page.getByTestId('merge-check')).toHaveCount(0);
  });

  test('a series heading\'s printed story day is its chip, and does not colour the band', async ({ page }) => {
    await open(page, 1280);
    const series = seeded.ids[AT.series] ?? '';
    await reach(page, seeded.ids, series);
    await expect(frame(page, series).getByTestId('frame-chip')).toHaveText('DAY 2');
    await expect(frame(page, series)).toHaveAttribute('data-tone', 'unknown');
    await frame(page, series).getByTestId('scene-slug').click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', series);
    await expect(page.getByTestId('panel-plate')).toContainText('DAY 2');
    await expect(page.getByTestId('panel-story-day')).toHaveText('DAY 2');
  });

  test('a time the heading printed but the parser would not resolve is never called absent', async ({ page }) => {
    await open(page, 1280);
    const later = seeded.ids[AT.later] ?? '';
    await reach(page, seeded.ids, later);
    // Nothing resolved, so the plain band — never a guessed colour.
    await expect(frame(page, later)).toHaveAttribute('data-tone', 'unknown');
    await frame(page, later).getByTestId('scene-slug').click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', later);
    await expect(page.getByTestId('panel-time-absent')).toHaveText('not resolved');
    await expect(page.getByTestId('panel-time')).toContainText('as printed: LATER');

    // With no time read at all, the panel says it was not read — never that the heading has none.
    const at = [...seeded.ids.keys()].find((i) => headingAt(i).printed === null && headingAt(i).side !== null) ?? -1;
    expect(at, 'the seed has a heading with a side and no time').toBeGreaterThanOrEqual(0);
    const untimed = seeded.ids[at] ?? '';
    await reach(page, seeded.ids, untimed);
    await frame(page, untimed).getByTestId('scene-slug').click();
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', untimed);
    await expect(page.getByTestId('panel-time-absent')).toHaveText('not read from the heading');
    await expect(page.getByTestId('panel-time')).not.toContainText('as printed');
  });

  test('the find box narrows the strip by label, heading or speaker, says when nothing matches, and clears', async ({ page }) => {
    await open(page, 1280);
    const strip = page.getByTestId('scene-strip');
    const input = page.getByTestId('scene-find-input');
    await expect(input).toHaveAccessibleName('Find');

    // From the far end of the strip, so the narrowed strip has to come back to its start to show anything.
    await strip.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect(page.getByTestId('strip-next')).toBeDisabled();
    // Several characters, typed one at a time: a box that drops focus or a keystroke fails here.
    await input.pressSequentially('guest');
    await expect(input).toHaveValue('guest');
    await expect(strip).toHaveAttribute('data-total', '1');
    await expect(frame(page, seeded.ids[AT.crowd] ?? '')).toBeVisible();
    await expect(page.getByTestId('scene-find-result')).toHaveText('1 scene matches');
    // The panel follows the sheet to the one scene left on it.
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', seeded.ids[AT.crowd] ?? '');
    // The script's count stays the script's.
    await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);

    // A label is matched whole: 14 is the scene printed 14 (its heading reads ROOM 14), and no other.
    const fourteen = seeded.ids[13] ?? '';
    await input.fill('');
    await input.pressSequentially('14');
    await expect(strip).toHaveAttribute('data-total', '1');
    await expect(frame(page, fourteen).getByTestId('scene-number')).toHaveText('14');

    // Nothing matches: said rather than drawn as an empty strip, and the scene the reader had stays open.
    await input.fill('');
    await input.pressSequentially('zzz');
    await expect(page.getByTestId('scene-find-none')).toBeVisible();
    await expect(page.getByTestId('scene-strip')).toHaveCount(0);
    await expect(page.getByTestId('scene-find-result')).toHaveText('No scene matches “zzz”');
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', fourteen);

    // Escape clears it, and every frame is back.
    await input.press('Escape');
    await expect(input).toHaveValue('');
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES));

    // Merging reads the whole script, so starting a merge clears the find and holds the box.
    await input.pressSequentially('guest');
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', '1');
    await page.getByTestId('merge-start').click();
    await expect(input).toHaveValue('');
    await expect(input).toBeDisabled();
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES));
    await page.getByTestId('merge-cancel').click();
    await expect(input).toBeEnabled();
  });

  test('sir\'s "+" opens the add form after that scene, and "⇄" ticks the two for a merge', async ({ page }) => {
    await open(page, 1280);
    await expect(page.getByTestId('gap-hint')).toBeVisible();
    const here = seeded.ids[AT.crowd] ?? '';
    const after = seeded.ids[AT.crowd + 1] ?? '';
    // Printed as their place in the seed + 1: the crowd scene is printed 6.
    const label = `scene ${AT.crowd + 1}`;
    await reach(page, seeded.ids, here);
    // The column is found by the scene it follows, never by its place in the strip.
    const column = page.locator(`[data-testid="strip-gap"][data-after="${here}"]`);
    await expect(column.getByTestId('gap-add')).toHaveAccessibleName(`Add a scene after ${label}`);
    await expect(column.getByTestId('gap-merge')).toHaveAccessibleName(`Merge ${label} and scene ${AT.crowd + 2}`);

    // "+": the add form, anchored after this scene, with the heading field ready to type in.
    await column.getByTestId('gap-add').click();
    await expect(page.getByTestId('add-form')).toBeVisible();
    await expect(page.getByTestId('add-anchor')).toContainText(`New scene after ${label}`);
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', here);
    const slug = page.getByTestId('add-slug');
    await expect(slug).toBeFocused();
    // Typed a character at a time, and every one kept.
    await slug.pressSequentially('INT. ROOM 99 - NIGHT');
    await expect(slug).toHaveValue('INT. ROOM 99 - NIGHT');
    await page.getByTestId('add-cancel').click();
    await expect(page.getByTestId('add-form')).toHaveCount(0);

    // "⇄": merge mode with both ticked, and nothing written until Confirm.
    await reach(page, seeded.ids, here);
    await column.getByTestId('gap-merge').click();
    await expect(page.getByTestId('merge-hint')).toHaveText('2 selected');
    await expect(frame(page, here)).toHaveAttribute('data-checked', 'true');
    await expect(frame(page, after)).toHaveAttribute('data-checked', 'true');
    await expect(page.getByTestId('merge-confirm')).toBeEnabled();
    // In merge mode the column is gone and the strip is back to its plain stride.
    await expect(page.getByTestId('strip-gap')).toHaveCount(0);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-stride', String(PLAIN_STRIDE));
    await page.getByTestId('merge-cancel').click();
    await expect(page.getByTestId('merge-check')).toHaveCount(0);
    await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);

    // On a narrowed sheet the frame after a frame is not the scene after it, so there is no column.
    await expect(page.getByTestId('strip-gap')).not.toHaveCount(0);
    await page.getByTestId('scene-find-input').pressSequentially('guest');
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', '1');
    await expect(page.getByTestId('strip-gap')).toHaveCount(0);
    await expect(page.getByTestId('gap-hint')).toHaveCount(0);
  });

  test('Undo takes back what this page wrote, by its own entry, and Redo writes it again', async ({ page }) => {
    await open(page, 1280);
    const undo = page.getByTestId('undo');
    const redo = page.getByTestId('redo');
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();

    // An approval: Undo can take it back, and its description says which scene.
    const target = seeded.ids[2] ?? '';
    await reach(page, seeded.ids, target);
    await frame(page, target).getByTestId('approve').click();
    await expect(frame(page, target)).toHaveAttribute('data-approved', 'true');
    await expect(undo).toBeEnabled();
    await expect(undo).toHaveAttribute('title', 'Undo the approval of scene 3');
    await expect(undo).toHaveText('↶ Undo (1)');

    await undo.click();
    await expect(frame(page, target)).toHaveAttribute('data-approved', 'false');
    await expect(undo).toBeDisabled();
    await expect(redo).toHaveAttribute('title', 'Redo the approval of scene 3');
    await redo.click();
    await expect(frame(page, target)).toHaveAttribute('data-approved', 'true');
    await expect(redo).toBeDisabled();

    // A merge from "⇄", confirmed, then undone: every scene is back, and the panel is on the first of the two.
    const here = seeded.ids[AT.crowd] ?? '';
    await reach(page, seeded.ids, here);
    await page.locator(`[data-testid="strip-gap"][data-after="${here}"]`).getByTestId('gap-merge').click();
    await page.getByTestId('merge-confirm').click();
    await expect(page.getByTestId('merge-check')).toHaveCount(0);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES - 1));
    await expect(undo).toHaveAttribute('title', `Undo the merge of scene ${AT.crowd + 1} and scene ${AT.crowd + 2}`);
    await undo.click();
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(SCENES));
    await expect(page.getByTestId('scene-count')).toHaveText(`${SCENES} scenes`);
    await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', here);
  });

  test('printed, the sheet is every frame the strip holds, none cut, and nothing else of the page', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, 1280);
    // Not on screen: the copy exists only while the browser prints.
    await expect(page.getByTestId('print-frames')).toBeEnabled();
    await expect(page.getByTestId('strip-print')).toHaveCount(0);

    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    const sheet = page.getByTestId('strip-print');
    const printed = sheet.getByTestId('print-frame');
    // Every scene the parser counted, by id and in the script's order — not the strip's window of them.
    await expect(printed).toHaveCount(SCENES);
    expect(await printed.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-scene') ?? ''))).toEqual(seeded.ids);
    await expect(sheet.getByTestId('print-counts')).toHaveText(`Contact sheet · ${SCENES} scenes · ${SCENES} locations`);
    await expect(sheet.getByTestId('print-scope')).toHaveCount(0);
    // The crowd's one voice draws ◌, and paper has no tooltip to say what it means.
    await expect(sheet.locator('[data-mark="◌"]')).toHaveCount(1);

    await page.emulateMedia({ media: 'print' });
    // Nothing of the screen prints: not the strip, not the panel.
    await expect(page.getByTestId('scene-strip')).toBeHidden();
    await expect(page.getByTestId('scene-panel')).toBeHidden();
    await expect(sheet).toBeVisible();
    // Every frame, by id: one block a page cannot split, nothing past its edge or out of its bottom.
    await expect.poll(() => printed.evaluateAll((cells) => cells.flatMap((cell) => {
      const id = cell.getAttribute('data-scene') ?? '?';
      const out: string[] = [];
      if (getComputedStyle(cell).display !== 'inline-block') out.push(`${id}: not one block`);
      const card = cell.querySelector('.scene-card');
      if (card === null) return [`${id}: no frame`];
      for (const node of [card, ...card.querySelectorAll('.scene-frame__caption, .scene-frame__label, .scene-card__slug, .scene-card__facts dd, .scene-card__cast, .scene-frame__chip')]) {
        if (node.scrollWidth > node.clientWidth + 1) out.push(`${id}: ${node.className} is ${node.scrollWidth}px wide in ${node.clientWidth}px`);
      }
      const caption = card.querySelector('.scene-frame__caption');
      if (caption !== null && caption.scrollHeight > caption.clientHeight + 1) {
        out.push(`${id}: the caption needs ${caption.scrollHeight}px in ${caption.clientHeight}px`);
      }
      return out;
    })), { message: 'a printed frame is cut or runs past its edge' }).toEqual([]);

    // On paper: A4 landscape, many frames to a page — never one to a page, never a strip cut at the edge.
    const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const pages = pdf.match(/\/Type\s*\/Page(?!s)/g)?.length ?? -1;
    expect(pages, 'the PDF has pages').toBeGreaterThan(0);
    expect(pages, `${SCENES} frames took ${pages} pages`).toBeLessThanOrEqual(Math.ceil(SCENES / 8) + 1);
    const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf);
    expect(box, 'no page size in the PDF').not.toBeNull();
    expect(Math.round(Number(box?.[1] ?? -1)), 'not A4 landscape (842 x 595 pt)').toBe(842);
    expect(Math.round(Number(box?.[2] ?? -1))).toBe(595);

    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(sheet).toHaveCount(0);

    // Narrowed, it prints what the strip shows and says so on the paper.
    await page.getByTestId('scene-find-input').pressSequentially('guest');
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', '1');
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    await expect(printed).toHaveCount(1);
    await expect(printed).toHaveAttribute('data-scene', seeded.ids[AT.crowd] ?? '');
    await expect(sheet.getByTestId('print-scope')).toHaveText(`1 of ${SCENES} frames: matching “guest”`);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(sheet).toHaveCount(0);
  });

  test('a script with no scenes says so, and draws no strip', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/scene?script=${seeded.emptyScriptId}`);
    await pageReady(page);
    await expect(page.getByTestId('no-scenes')).toBeVisible();
    await expect(page.getByTestId('no-scenes')).toContainText('No scenes were found in this script');
    await expect(page.getByTestId('scene-strip')).toHaveCount(0);
    await expect(page.getByTestId('scene-panel')).toHaveCount(0);
    await expect(page.getByTestId('scene-workspace')).toHaveCount(0);
    // Nothing to find in, so no find box.
    await expect(page.getByTestId('scene-find')).toHaveCount(0);
  });
});
