/**
 * ══ ARTWORK, READ AS THREAD ══
 *
 * The claim under test is not "a canvas appeared". It is that an uploaded
 * design is CONVERTED — reduced to a small set of threads, laid out as spans
 * in a direction, and redrawn — and that every control changes the picture
 * rather than only a number beside it. So the assertions here read PIXELS off
 * the canvas wherever the claim is about what was drawn, and read the plan off
 * `data-plan` where the claim is about what was decided. Those answer
 * different questions, and a studio that decided correctly and drew nothing
 * would satisfy only the second.
 *
 * ── THE ARTWORK IS AUTHORED HERE, NOT COMMITTED ──
 *
 * Drawn into a canvas in the browser and handed to the file input as PNG
 * bytes. A committed binary fixture would be a design nobody can read in a
 * diff, and the whole point of this one is that its colours and proportions
 * are known exactly — three flat colours, in known shares, which is what makes
 * "the palette found the artwork's colours" a checkable statement.
 */
import { test, expect, type Page } from '@playwright/test';

import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/**
 * A flat three-colour mark on a white ground: a navy disc, a gold bar across
 * it, and the ground itself. Deliberately the shape of the artwork a costume
 * department actually gets — vector, flat, high contrast — rather than a
 * photograph, which is not what anybody embroiders.
 */
async function designBytes(page: Page): Promise<Buffer> {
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
    g.fillStyle = '#d8b13a';
    g.fillRect(64, 142, 192, 38);
    return c.toDataURL('image/png').split(',')[1] ?? '';
  });
  return Buffer.from(base64, 'base64');
}

/** ONE FLAT COLOUR, EDGE TO EDGE — nothing in it differs from its own
 * border. `removeBorderRegion` (background removal, on by default) floods
 * inward from the border and removes anything that matches it, so an image
 * like this loses its entire area: the border colour IS the whole image. */
async function uniformBytes(page: Page, hex: string): Promise<Buffer> {
  const base64 = await page.evaluate((h) => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 200;
    const g = c.getContext('2d');
    if (g === null) return '';
    g.fillStyle = h;
    g.fillRect(0, 0, 200, 200);
    return c.toDataURL('image/png').split(',')[1] ?? '';
  }, hex);
  return Buffer.from(base64, 'base64');
}

interface Plan {
  threads: string[];
  stitches: number;
  outline: number;
  span: number;
  gauge: number;
  style: string | null;
  pieces: number;
  unworked: number;
}

async function plan(page: Page): Promise<Plan> {
  const raw = await page.getByTestId('emb-canvas').getAttribute('data-plan');
  return JSON.parse(raw ?? '{"threads":[],"stitches":0}') as Plan;
}

/** How much of the canvas is covered by a given thread colour, in pixels.
 * Read off the drawing, which is the only place a thread choice can be shown
 * to have reached the picture. */
async function threadPixels(page: Page, rgb: [number, number, number]): Promise<number> {
  return page.getByTestId('emb-canvas').evaluate((c, target) => {
    if (!(c instanceof HTMLCanvasElement)) return -1;
    const g = c.getContext('2d');
    if (g === null) return -1;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      /* A generous radius: every stitch is drawn three times — shadow, thread,
         highlight — so the exact spool colour appears only along its middle. */
      if (Math.abs((d[i] ?? 0) - target[0]) < 46
        && Math.abs((d[i + 1] ?? 0) - target[1]) < 46
        && Math.abs((d[i + 2] ?? 0) - target[2]) < 46) n += 1;
    }
    return n;
  }, rgb);
}

async function openStudio(page: Page): Promise<void> {
  await page.goto('/embroidery');
  await expect(page.getByTestId('embroidery-studio')).toBeVisible();
}

/** A character to hang a costume off. The cast is the parser's output, so
 * nothing creates one over HTTP and every spec here seeds it directly. */
async function seedCharacter(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters
        (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1)
      returning id`;
    return c?.id ?? '';
  } finally { await sql.end({ timeout: 5 }); }
}

async function upload(page: Page): Promise<void> {
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await designBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  /* The plan is built from an image that decodes asynchronously, so the first
     touch of it waits for stitches to exist rather than reading an empty one. */
  await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(200);
}

test.describe('the embroidery studio', () => {
  let seeded: Seeded;

  test.beforeEach(async ({ page, context }) => {
    seeded = await seedOrg('embroidery');
    await useSession(context, seeded);
    await openStudio(page);
  });

  /**
   * BEFORE ANYTHING IS UPLOADED THERE IS NOTHING TO SHOW, AND IT SAYS SO.
   * An empty canvas and an empty state look identical to everybody except the
   * person who wrote the component.
   */
  test('says what to do before a design exists', async ({ page }) => {
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
    await expect(page.getByTestId('emb-no-palette')).toBeVisible();
    await expect(page.getByTestId('emb-export')).toBeDisabled();
    await expect(page.getByTestId('emb-save')).toBeDisabled();
  });

  /**
   * ── THE CENTRAL CLAIM ──
   *
   * The artwork's own colours are found, and the design is redrawn as spans of
   * thread. Both halves matter: finding three colours and drawing nothing is a
   * palette, and drawing something without reducing the colours is a filter.
   */
  test('reduces the artwork to threads and redraws it as stitches', async ({ page }) => {
    await upload(page);
    const built = await plan(page);

    /* Three flat colours went in. The ground is removed by default, so what is
       WORKED is the disc and the bar — and the palette still lists all three,
       because a colour that vanished would read as the studio losing it. */
    await expect(page.getByTestId('emb-threads')).toBeVisible();
    expect(built.threads.length, 'the artwork did not resolve to a small thread set')
      .toBeGreaterThanOrEqual(2);
    expect(built.threads.length, 'the palette kept edge fringing as if it were a colour')
      .toBeLessThanOrEqual(4);
    expect(built.stitches, 'nothing was planned').toBeGreaterThan(200);
    expect(built.outline, 'the shapes were not edged').toBeGreaterThan(20);

    /* And it was DRAWN. A navy disc means navy thread on the canvas. */
    expect(await threadPixels(page, [34, 64, 124]), 'no blue thread was drawn')
      .toBeGreaterThan(500);
  });

  /**
   * A THREAD CHANGE REACHES THE PICTURE.
   *
   * The failure this guards is a colour picker that updates its own swatch and
   * nothing else — which looks completely correct until somebody compares the
   * canvas with the control.
   */
  test('changing a thread colour changes the thread that is drawn', async ({ page }) => {
    await upload(page);
    const before = await threadPixels(page, [179, 38, 31]);

    /* The first colour that is actually WORKED. Not simply row 0: background
       removal drops the ground, and on artwork where the same colour also
       appears INSIDE the design — a light ring within a dark disc — row 0 is
       kept and the ground is not. Which row is which depends on the artwork,
       so the row is chosen by the flag rather than by its position. */
    const row = page.locator('[data-testid^="emb-thread-row-"][data-worked="true"]').first();
    const index = (await row.getAttribute('data-testid'))?.replace('emb-thread-row-', '') ?? '1';
    await page.getByTestId(`emb-thread-${index}-red`).click();
    await expect.poll(async () => (await plan(page)).threads.includes('red')).toBe(true);

    const after = await threadPixels(page, [179, 38, 31]);
    expect(after, 'the thread was chosen but never drawn').toBeGreaterThan(before + 500);
  });

  /** Each style is a different geometry, and it has to be a different picture.
   * Asserted on the plan AND on the canvas, because a style that only changed
   * a label would still satisfy the first. */
  test('each embroidery style is a different piece of work', async ({ page }) => {
    await upload(page);
    const shots: Record<string, string> = {};
    for (const style of ['flat', 'satin', 'puff'] as const) {
      await page.getByTestId(`emb-style-${style}`).click();
      await expect.poll(async () => (await plan(page)).style).toBe(style);
      shots[style] = await page.getByTestId('emb-canvas')
        .evaluate((c) => (c instanceof HTMLCanvasElement ? c.toDataURL().slice(-4000) : ''));
    }
    expect(shots['flat']).not.toBe(shots['satin']);
    expect(shots['satin']).not.toBe(shots['puff']);
  });

  /** Density is a count of stitches, so it is checkable as one. */
  test('density changes how many stitches are worked', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-density-low').click();
    await expect.poll(async () => (await plan(page)).style).not.toBe(null);
    const low = (await plan(page)).stitches;

    await page.getByTestId('emb-density-high').click();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(low);
    const high = (await plan(page)).stitches;
    expect(high, 'high density is not denser than low').toBeGreaterThan(low * 1.5);
  });

  /** Stitch length and thread thickness are dimensions, and both are stated in
   * the plan in the units the renderer uses — so a control that moved neither
   * cannot pass. */
  test('stitch length and thread thickness change the thread itself', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-length-short').click();
    await expect.poll(async () => (await plan(page)).span).toBeGreaterThan(0);
    const short = (await plan(page)).span;
    await page.getByTestId('emb-length-long').click();
    await expect.poll(async () => (await plan(page)).span).toBeGreaterThan(short);

    await page.getByTestId('emb-thickness-fine').click();
    await expect.poll(async () => (await plan(page)).gauge).toBeGreaterThan(0);
    const fine = (await plan(page)).gauge;
    await page.getByTestId('emb-thickness-heavy').click();
    await expect.poll(async () => (await plan(page)).gauge).toBeGreaterThan(fine);
  });

  /**
   * ── BACKGROUND ──
   *
   * With it removed the ground is not stitched, and the studio SAYS which
   * colour that was rather than dropping it off the list. Keeping it stitches
   * more, which is the whole of the difference and is measurable as one.
   */
  test('background removal stops the ground being stitched, and says so', async ({ page }) => {
    await upload(page);
    await expect(page.locator('[data-testid^="emb-thread-off-"]').first()).toBeVisible();
    const removed = (await plan(page)).stitches;

    await page.getByTestId('emb-background-keep').click();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(removed);
    await expect(page.locator('[data-testid^="emb-thread-off-"]')).toHaveCount(0);

    await page.getByTestId('emb-background-remove').click();
    await expect.poll(async () => (await plan(page)).stitches).toBe(removed);
  });

  /**
   * ── THE DEGENERATE CASE BACKGROUND REMOVAL DOES NOT WARN ABOUT ──
   *
   * The test above removes a GROUND the artwork also has real content on. A
   * perfectly uniform image has no "real content" at all: its border colour
   * IS the whole image, so `removeBorderRegion` floods it away entirely.
   * `plan` still comes back non-null (so `ready` is true) with ZERO
   * stitches — and the plan's own `unworked` guarantee does not catch this
   * either, because an entirely-removed region has zero PIECES, so
   * `unworked` reads 0 of 0: satisfied by having nothing to check, not by
   * everything having worked. Proves the fix: an honest message appears,
   * Export and Save are off while nothing is worked, and switching
   * background removal off (the one control that can fix it, never gated
   * on `ready`) recovers a real, exportable, saveable design.
   */
  test('a plan with zero stitches is reported honestly, and recovering from it actually works', async ({ page }) => {
    const org = seeded;
    const characterId = await seedCharacter(org);
    const costumeId = await page.evaluate(async (id) => {
      const made = await fetch(`/api/characters/${id}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Empty-plan rig' }),
      });
      const body = await made.json() as { id?: string };
      return body.id ?? null;
    }, characterId);
    expect(costumeId, 'could not seed a costume to save onto').toBeTruthy();

    await page.reload();
    await page.getByTestId('emb-file').setInputFiles({
      name: 'flat.png', mimeType: 'image/png', buffer: await uniformBytes(page, '#5a8f3c'),
    });
    await expect(page.getByTestId('emb-canvas')).toBeVisible();
    await expect.poll(async () => (await plan(page)).stitches).toBe(0);

    // THE HONEST MESSAGE, naming the likely cause and the real way out.
    await expect(page.getByTestId('emb-empty-plan')).toBeVisible();
    await expect(page.getByTestId('emb-empty-plan')).toContainText('Nothing will actually be stitched');
    // THE SUMMARY STILL SHOWS THE FACT — "0 stitches" is a real number,
    // not hidden, only now explained.
    await expect(page.getByTestId('emb-summary')).toContainText('0');
    await expect(page.getByTestId('emb-summary')).toContainText('stitches');

    // NEITHER ACTION IS OFFERED for an embroidery nobody will ever see.
    await expect(page.getByTestId('emb-export')).toBeDisabled();
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId ?? '');
    await expect(page.getByTestId('emb-save')).toBeDisabled();

    // THE REAL WAY OUT, which stayed reachable the whole time: it is not
    // gated on `ready`.
    await page.getByTestId('emb-background-keep').click();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(0);
    await expect(page.getByTestId('emb-empty-plan')).toHaveCount(0);
    await expect(page.getByTestId('emb-export')).toBeEnabled();
    await expect(page.getByTestId('emb-save')).toBeEnabled();

    // AND THE RECOVERY IS REAL, not just a re-enabled button: a genuine
    // export and a genuine save both go through.
    const download = page.waitForEvent('download');
    await page.getByTestId('emb-export').click();
    const file = await download;
    expect(file.suggestedFilename().endsWith('.png')).toBe(true);

    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
    const stored = await page.evaluate(async (id) => {
      const r = await fetch(`/api/costumes/${id}`);
      const body = await r.json() as { config?: { embroidery?: Record<string, unknown> | null } };
      return body.config?.embroidery ?? null;
    }, costumeId ?? '');
    expect(stored, 'the recovered design must actually reach the costume').not.toBeNull();
  });

  /** Simplify must reduce detail without destroying the design — and the
   * original has to survive it, which is what the comparison is for. */
  test('simplify reduces detail and leaves the original untouched', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-simplify').fill('0');
    await expect(page.getByTestId('emb-simplify-value')).toHaveText('None');
    const plain = (await plan(page)).outline;

    await page.getByTestId('emb-simplify').fill('3');
    await expect(page.getByTestId('emb-simplify-value')).toHaveText('Strong');
    expect((await plan(page)).outline, 'simplifying did not reduce the detail')
      .toBeLessThanOrEqual(plain);
    expect((await plan(page)).stitches, 'simplifying destroyed the design').toBeGreaterThan(200);

    /* THE ORIGINAL IS STILL THERE. A destructive simplify would be the one
       thing this control must never be. */
    await page.getByTestId('emb-mode-original').click();
    await expect(page.getByTestId('emb-canvas')).toHaveAttribute('data-mode', 'original');
    expect(await threadPixels(page, [29, 63, 122]), 'the original artwork was altered')
      .toBeGreaterThan(1000);
  });

  /** Original, embroidery and the two either side of a wipe. */
  test('the original stays available beside the embroidery', async ({ page }) => {
    await upload(page);
    for (const mode of ['original', 'embroidery', 'split'] as const) {
      await page.getByTestId(`emb-mode-${mode}`).click();
      await expect(page.getByTestId('emb-canvas')).toHaveAttribute('data-mode', mode);
    }
    /* The divider used to be a range input below the picture and is now a
       handle ON it. Same claim, and the drag test below is the stronger one. */
    await expect(page.getByTestId('emb-wipe')).toBeVisible();
  });

  /**
   * ── THE COMPARISON IS A COMPARISON ──
   *
   * A wipe that does not move is two pictures stacked. So this drags the
   * divider and reads the ARTWORK back off the canvas at a point the drag
   * uncovered: at the left the original's flat navy is showing there, and
   * after the drag the same point is stitched, which is a different pixel
   * pattern rather than a different label.
   */
  test('dragging the divider uncovers the original', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-mode-split').click();
    const wipe = page.getByTestId('emb-wipe');
    await expect(wipe).toBeVisible();

    const flatNavy = async (): Promise<number> => page.getByTestId('emb-canvas')
      .evaluate((c) => {
        if (!(c instanceof HTMLCanvasElement)) return -1;
        const g = c.getContext('2d');
        if (g === null) return -1;
        /* A band down the RIGHT-HAND quarter, which starts out embroidered. */
        const d = g.getImageData(Math.round(c.width * 0.72), 0, 2, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          /* The artwork's own #1d3f7a, close to exactly: a STITCHED navy is
             the spool colour drawn three times over fabric and lands on the
             thread box's #22407c, which is outside this radius. */
          if (Math.abs((d[i] ?? 0) - 29) < 10 && Math.abs((d[i + 1] ?? 0) - 63) < 10
            && Math.abs((d[i + 2] ?? 0) - 122) < 10) n += 1;
        }
        return n;
      });

    const before = await flatNavy();
    const box = await wipe.boundingBox();
    const frame = await page.getByTestId('emb-canvas').boundingBox();
    if (box === null || frame === null) throw new Error('no divider to drag');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width * 0.92, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();

    await expect.poll(flatNavy, { message: 'the divider moved nothing' })
      .toBeGreaterThan(before + 40);
  });

  /**
   * ── NO PIECE OF THE ARTWORK IS LEFT UNSTITCHED ──
   *
   * The fill samples on a grid a pitch apart, so a shape narrower than that
   * can fall between two rows and receive NO stitches. It does not come out
   * thin, it comes out ABSENT — a rule under a wordmark disappeared entirely,
   * and nothing on the screen said it had.
   *
   * The first version of this test drew one hairline and counted its colour on
   * the canvas. That was not a test: removing the run stitch left it green,
   * because a bar spanning the width is hit by the grid whenever a sample row
   * happens to land inside it, which is a property of where it was drawn.
   *
   * So the assertion is the PLAN'S OWN IMPOSSIBILITY instead. A piece of the
   * region map with no stitches is a thing the plan must never emit, whatever
   * the artwork; it is reported on the plan, and it is checked here across
   * three shapes and every density, which is where the grid spacing changes.
   */
  test('every piece of the artwork gets stitches, at every density', async ({ page }) => {
    /*
     * A disc, three HAIRLINES at different offsets, and A ROW OF SMALL MARKS
     * SET CLOSE TOGETHER.
     *
     * Each part is there for a reason a previous version of this test missed.
     * The offsets matter because a single line proves nothing — a single line
     * can be lucky about where the grid samples fall. The CLUSTER matters
     * because the run stitch spaces itself out on a grid of its own, and that
     * grid was shared across the whole design: two separate marks landing in
     * one cell collided and the second was dropped. Three hairlines far apart
     * never collide, so the fixture that had only those passed against it.
     *
     * This is the same lesson as the offsets, one level up: separate shapes
     * near each other are a different case from separate shapes far apart.
     */
    const bytes = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const g = c.getContext('2d');
      if (g === null) return '';
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#1d3f7a';
      g.beginPath();
      g.arc(256, 256, 200, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#d8b13a';
      for (const y of [140, 253, 372]) g.fillRect(70, y, 372, 3);
      /* Twelve marks, four pixels apart: several share one cell of the run
         grid, which is the collision this fixture exists to produce. */
      for (let i = 0; i < 12; i += 1) g.fillRect(150 + i * 8, 200, 4, 4);
      return c.toDataURL('image/png').split(',')[1] ?? '';
    });
    await page.getByTestId('emb-file').setInputFiles({
      name: 'hairlines.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64'),
    });
    await expect(page.getByTestId('emb-canvas')).toBeVisible();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(200);

    for (const density of ['low', 'medium', 'high'] as const) {
      await page.getByTestId(`emb-density-${density}`).click();
      await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(200);
      const built = await plan(page);
      /* NOT VACUOUS, AND THE CLUSTER HAS TO BE IN IT. The disc, three lines
         and twelve marks; a piece count in single figures means the marks
         merged or were filtered out before the thing under test ran, and
         "none unworked" would then be a statement about a different design. */
      expect(built.pieces, `${density}: the cluster is not in the region map`)
        .toBeGreaterThan(12);
      expect(built.unworked, `${density}: a piece of the design was dropped`).toBe(0);
    }
  });

  /**
   * ── WHAT WAS DECIDED, IN WORDS, AND TRUE ──
   *
   * The summary is read by somebody who will not read four segmented controls,
   * so it has to agree with the plan that was drawn rather than with the
   * settings that were asked for.
   */
  test('the summary describes the design that was actually drawn', async ({ page }) => {
    await upload(page);
    const summary = page.getByTestId('emb-summary');
    await expect(summary).toContainText('Satin stitch');
    await expect(summary).toContainText('Medium density');
    await expect(summary).toContainText(`${(await plan(page)).stitches.toLocaleString()}`);

    await page.getByTestId('emb-style-puff').click();
    await expect(summary).toContainText('3D Puff stitch');
    await page.getByTestId('emb-density-high').click();
    await expect(summary).toContainText('High density');
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(200);
    await expect(summary).toContainText(`${(await plan(page)).stitches.toLocaleString()}`);
  });

  /**
   * ── THE SPOOL HAS A NAME ──
   *
   * A ring around one of eight identical dots says which is chosen and never
   * says what it is. "Blue" is how a costume department refers to it, and it
   * is the only part of this panel that survives being read aloud.
   */
  test('each worked colour names the spool it is worked in', async ({ page }) => {
    await upload(page);
    const name = page.getByTestId('emb-thread-name-1');
    await expect(name).toHaveText('Blue');
    await page.getByTestId('emb-thread-1-green').click();
    await expect(name).toHaveText('Green');
  });

  /**
   * ── ZOOM MAGNIFIES, AND DOES NOT STRETCH ──
   *
   * Two defects here, and the second was only visible because the first was
   * fixed. `max-width: 100%` on the frame meant a zoom grew the height and
   * left the width alone. Underneath that, the fit was measured against
   * `clientWidth`, WHICH INCLUDES PADDING — so the frame came out wider than
   * the space it sits in, the max-width squeezed it back, and the picture was
   * stretched horizontally by exactly the padding at every zoom including the
   * default. Both halves looked correct in the code.
   *
   * So the assertion is the artwork's own aspect ratio, held at every zoom.
   */
  test('zoom magnifies the preview without distorting it', async ({ page }) => {
    /* Deliberately NOT square: a square design cannot show a stretch. */
    const bytes = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 300;
      const g = c.getContext('2d');
      if (g === null) return '';
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 600, 300);
      g.fillStyle = '#1d3f7a';
      g.fillRect(60, 60, 480, 180);
      g.fillStyle = '#d8b13a';
      g.fillRect(140, 110, 320, 80);
      return c.toDataURL('image/png').split(',')[1] ?? '';
    });
    await page.getByTestId('emb-file').setInputFiles({
      name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64'),
    });
    await expect(page.getByTestId('emb-canvas')).toBeVisible();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(200);

    const drawn = async (): Promise<{ w: number; h: number }> => {
      const box = await page.getByTestId('emb-canvas').boundingBox();
      if (box === null) throw new Error('nothing drawn');
      return { w: box.width, h: box.height };
    };

    const fitted = await drawn();
    /* NOT VACUOUS: there is a picture, and it is the shape of the artwork. */
    expect(fitted.w).toBeGreaterThan(100);
    expect(fitted.w / fitted.h, 'the fitted preview is not the artwork\'s shape')
      .toBeCloseTo(2, 1);

    for (const [step, factor] of [[2, 2], [3, 3]] as const) {
      await page.getByTestId(`emb-zoom-${step}`).click();
      await expect.poll(async () => Math.round((await drawn()).w))
        .toBeGreaterThan(Math.round(fitted.w * factor) - 12);
      const at = await drawn();
      expect(at.w / at.h, `${step}x stretched the picture`).toBeCloseTo(2, 1);
      expect(at.w / fitted.w, `${step}x did not magnify by ${step}`).toBeCloseTo(factor, 1);
      /* AND IT STAYS INSIDE ITS COLUMN. A canvas three times the width of the
         page pushed the preview under the right-hand rail, because a grid
         item's automatic minimum is its min-content. */
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        `${step}x burst the layout sideways`,
      ).toBe(true);
    }

    await page.getByTestId('emb-zoom-1').click();
    await expect.poll(async () => Math.round((await drawn()).w)).toBe(Math.round(fitted.w));
  });

  /**
   * ── ON THE COSTUME ──
   *
   * A preset is a position and a size, and both have to reach the garment. The
   * placement is read back off the garment canvas rather than off the controls,
   * so a preset that moved a slider and not the design fails.
   */
  test('placement presets, scale and rotation move the design on the garment', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-view-garment').click();
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();

    const placed = async (): Promise<{ x: number; y: number; scale: number; rotation: number; preset: string; placed: boolean }> =>
      JSON.parse(await page.getByTestId('emb-garment-canvas').getAttribute('data-placement') ?? '{}');

    await expect.poll(async () => (await placed()).placed).toBe(true);
    const left = await placed();
    expect(left.preset).toBe('left-chest');

    await page.getByTestId('emb-placement-centre-chest').click();
    await expect.poll(async () => (await placed()).preset).toBe('centre-chest');
    const centre = await placed();
    expect(centre.x, 'the centre preset is not centred').toBeCloseTo(0.5, 2);
    expect(centre.scale, 'a chest motif is not larger than a left-chest one')
      .toBeGreaterThan(left.scale);

    await page.getByTestId('emb-scale').fill('0.5');
    await expect.poll(async () => (await placed()).scale).toBeCloseTo(0.5, 2);
    await page.getByTestId('emb-rotation').fill('30');
    await expect.poll(async () => (await placed()).rotation).toBeCloseTo(30, 1);
    /* Touching either makes it a custom placement, because it is no longer the
       preset it was — a preset that keeps its name after being moved is a
       label that has stopped being true. */
    expect((await placed()).preset).toBe('custom');
  });

  /** Reset puts the settings and the placement back. */
  test('reset returns the design to where it started', async ({ page }) => {
    await upload(page);
    const start = await plan(page);

    await page.getByTestId('emb-style-flat').click();
    await page.getByTestId('emb-density-high').click();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(start.stitches);

    await page.getByTestId('emb-reset').click();
    await expect.poll(async () => (await plan(page)).style).toBe(start.style);
    await expect.poll(async () => (await plan(page)).stitches).toBe(start.stitches);
  });

  /**
   * ── SAVED ONTO THE COSTUME, AND STILL THERE AFTER A RELOAD ──
   *
   * The whole integration in one test: a design reaches a costume's own record
   * through the costume API, and the settings that produced it come back. A
   * save that only lived in this component's state would pass everything above
   * and nothing here.
   */
  test('a design saves onto a costume and survives a reload', async ({ page }) => {
    const org = seeded;
    /* The cast comes from the parser, so there is no route that creates one —
       it is seeded the way every other spec here seeds one. The COSTUME goes
       through the real API, because that is the path this feature writes to. */
    const characterId = await seedCharacter(org);
    const costumeId = await page.evaluate(async (id) => {
      const made = await fetch(`/api/characters/${id}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Field jacket' }),
      });
      const body = await made.json() as { id?: string };
      return body.id ?? null;
    }, characterId);
    expect(costumeId, 'could not seed a costume to save onto').toBeTruthy();
    const character = { characterId, costumeId };

    await page.reload();
    await upload(page);
    await page.getByTestId('emb-style-puff').click();
    await expect.poll(async () => (await plan(page)).style).toBe('puff');
    await page.getByTestId('emb-placement-back').click();

    await page.getByTestId('emb-character').selectOption(character?.characterId ?? '');
    await expect.poll(async () =>
      page.getByTestId('emb-costume').inputValue()).toBe(character?.costumeId ?? '');

    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    /* Read back from the API, not from the screen: the claim is that it
       reached the database. */
    const stored = await page.evaluate(async (id) => {
      const r = await fetch(`/api/costumes/${id}`);
      const body = await r.json() as { config?: { embroidery?: Record<string, unknown> | null } };
      return body.config?.embroidery ?? null;
    }, character?.costumeId ?? '');

    expect(stored, 'the costume has no embroidery on it').not.toBeNull();
    expect(stored?.['style']).toBe('puff');
    expect((stored?.['placement'] as { preset?: string } | undefined)?.preset).toBe('back');
    expect(stored?.['sourceKey'], 'the artwork itself was not stored').toBeTruthy();
    expect(Array.isArray(stored?.['threadKeys'])).toBe(true);

    /* AND THE COSTUME'S OWN FIELDS SURVIVED IT. `config` is replaced wholesale
       by the costume route, so a save that sent only the embroidery block
       would silently wipe the colours and accessories somebody set in the
       costume editor. */
    const rest = await page.evaluate(async (id) => {
      const r = await fetch(`/api/costumes/${id}`);
      const body = await r.json() as { config?: Record<string, unknown> };
      return Object.keys(body.config ?? {}).sort();
    }, character?.costumeId ?? '');
    expect(rest).toContain('accessories');
    expect(rest).toContain('colors');
    expect(rest).toContain('components');
  });

  /**
   * ── A SAVED DESIGN COMES BACK ──
   *
   * The save reached the database and the next visit showed an empty studio,
   * which is indistinguishable from a save that failed — and worse than one,
   * because it looked fine at the time. Selecting the costume now restores
   * every setting and the placement, and names what is on it.
   *
   * The artwork itself is NOT restored — its bytes are in storage under a key
   * with no download route yet — so this also asserts the screen SAYS that,
   * rather than leaving a teacher to work out why the canvas is blank.
   */
  test('a saved design is restored when its costume is chosen again', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const costumeId = await page.evaluate(async (id) => {
      const made = await fetch(`/api/characters/${id}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Parade tunic' }),
      });
      return ((await made.json()) as { id?: string }).id ?? null;
    }, characterId);
    expect(costumeId, 'could not seed a costume').toBeTruthy();

    await page.reload();
    await upload(page);
    await page.getByTestId('emb-style-puff').click();
    await page.getByTestId('emb-density-high').click();
    await page.getByTestId('emb-length-long').click();
    await page.getByTestId('emb-thread-1-green').click();
    /* READ THE PLAN BEFORE TOUCHING THE PLACEMENT. Choosing a preset moves the
       stage to the garment on purpose — you asked to see it placed — so the
       design canvas is gone by then and `plan()` would be reading nothing. */
    await expect.poll(async () => (await plan(page)).style).toBe('puff');
    const saved = (await plan(page)).threads;
    /* ROTATE FIRST, THEN CHOOSE THE PRESET. Nudging any single control marks
       the placement CUSTOM — correctly, because it is no longer the preset —
       whereas choosing a preset deliberately keeps the rotation you set. So
       this order leaves both facts on the placement to be restored, and the
       other order would leave only one. */
    await page.getByTestId('emb-rotation').fill('24');
    await page.getByTestId('emb-placement-sleeve').click();

    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    /* A REAL RELOAD. Restoring from state still in memory would prove nothing
       — the defect was that nothing read the costume back on a fresh page. */
    await page.reload();
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);

    await expect(page.getByTestId('emb-saved')).toBeVisible();
    await expect(page.getByTestId('emb-saved')).toContainText('3D Puff');
    /* It says what it did NOT bring back, too. */
    await expect(page.getByTestId('emb-saved')).toContainText('not re-opened for you');

    await expect(page.getByTestId('emb-style-puff')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-density-high')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-length-long')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-placement-sleeve')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-rotation')).toHaveValue('24');

    /* AND THE THREAD CHOICES COME BACK WITH THE ARTWORK THEY BELONG TO.
       They cannot be applied before it, because which artwork colour each
       spool belongs to is not known until the palette has been read. */
    await upload(page);
    await expect.poll(async () => (await plan(page)).threads.join(','))
      .toBe(saved.join(','));
    expect(saved, 'the fixture never had a green thread to restore').toContain('green');
  });

  /**
   * THE EXPORT IS A PNG AND SAYS SO — in the control, beside it, and in the
   * filename it lands under. A preview mistaken for a machine file is a costume
   * department sending a picture to a machine shop.
   */
  test('exports a preview PNG, labelled as a preview', async ({ page }) => {
    await upload(page);
    await expect(page.getByTestId('emb-export')).toContainText('Preview PNG');
    /* Tightened from 'not a machine file': the screen now names the formats
       somebody would otherwise expect, which is the claim that matters. */
    await expect(page.getByTestId('embroidery-studio'))
      .toContainText('not a DST/PES machine file');

    const download = page.waitForEvent('download');
    await page.getByTestId('emb-export').click();
    const file = await download;
    expect(file.suggestedFilename()).toContain('embroidery-preview');
    expect(file.suggestedFilename().endsWith('.png')).toBe(true);
  });

  /**
   * ── THE SELECTION FURNITURE IS NOT IN THE FILE ──
   *
   * The garment view draws a dashed box and four handles around the design so
   * it is obvious it can be dragged. The export re-runs the same compositing
   * function at a larger size, so anything painted into the canvas for the
   * benefit of the person looking at it would be painted into the file too —
   * and a mockup with editor furniture across it is not noticed until it has
   * been sent to somebody.
   *
   * The accent red the marquee is drawn in is the thing to look for: it is in
   * neither the garment nor this artwork, so ANY of it in the file is the box.
   */
  test('the selection box never reaches the exported file', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-view-garment').click();
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
    /* On screen it IS there — otherwise this passes by the box not existing. */
    await expect(page.getByTestId('emb-marquee')).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByTestId('emb-export').click();
    const file = await download;
    const path = await file.path();

    const accent = await page.evaluate(async (src) => {
      const img = new Image();
      await new Promise((done, fail) => {
        img.onload = done;
        img.onerror = fail;
        img.src = src;
      });
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      if (g === null) return -1;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] ?? 0;
        const gr = d[i + 1] ?? 0;
        const b = d[i + 2] ?? 0;
        /* Strongly red and clearly not the artwork: the marquee's accent. */
        if (r > 150 && gr < 90 && b < 80) n += 1;
      }
      return n;
    }, `data:image/png;base64,${(await import('node:fs')).readFileSync(path).toString('base64')}`);

    expect(accent, 'the selection box was drawn into the export').toBeLessThan(20);
  });

  /**
   * REAL PHOTOGRAPHED GARMENTS (Phase 56, re-sourced after the first pair
   * read as amateur -- clean studio photography now, full source/licence
   * record including why black was dropped rather than replaced in
   * `docs/embroidery-garment-photo-licenses.md`) — the "On the costume"
   * view's garment is no longer always the flat illustration. A picker
   * offers two real, licensed t-shirt photographs alongside it; switching
   * between them must actually change what `composeOnGarment` draws onto
   * `emb-garment-canvas`, and the embroidery itself must still be present
   * on every one of them -- the same compositor, not a second rendering
   * path, so this is checking the WIRING (does the right image reach the
   * canvas), not re-proving the compositor itself (already covered
   * directly, with real photos, by Phases 53-55's own tests).
   */
  test('the garment picker switches between the illustration and two real photographed garments', async (
    { page, context },
  ) => {
    const org = await seedOrg('embroidery-garment-photos');
    await useSession(context, org);
    await openStudio(page);
    await upload(page);

    await page.getByTestId('emb-view-garment').click();
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
    await expect(page.getByTestId('emb-garment-illustration')).toHaveAttribute('aria-pressed', 'true');

    // Lower-centre of the canvas -- well outside the embroidery itself
    // (placed at the default left-chest position, upper-left) and, sampled
    // directly against both real photos before writing this assertion
    // (not guessed): white reads rgb(225,225,225), grey reads
    // rgb(104,119,116) at this exact point.
    const fabricColour = async (): Promise<[number, number, number]> => page.getByTestId('emb-garment-canvas').evaluate((c) => {
      if (!(c instanceof HTMLCanvasElement)) return [-1, -1, -1];
      const g = c.getContext('2d');
      if (g === null) return [-1, -1, -1];
      const d = g.getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.7), 1, 1).data;
      return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
    });

    await page.getByTestId('emb-garment-white-tee').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('emb-garment-white-tee')).toHaveAttribute('aria-pressed', 'true');
    const white = await fabricColour();
    expect(white[0], `the white photo's own fabric must read as a light colour (got rgb ${white.join(',')})`).toBeGreaterThan(180);

    await page.getByTestId('emb-garment-grey-tee').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('emb-garment-grey-tee')).toHaveAttribute('aria-pressed', 'true');
    const grey = await fabricColour();
    expect(grey[0], `the grey photo's own fabric must read darker than the white one's (white was ${white[0]}, grey was ${grey[0]})`)
      .toBeLessThan(white[0] - 60);

    // THE HONESTY LABEL -- a real photo must say so, and must say this
    // choice is not yet saved; the illustration's own caption must not
    // make either claim.
    await expect(page.getByText(/real photographed garment/i)).toBeVisible();
    await expect(page.getByText(/not yet saved as part of this costume/i)).toBeVisible();

    await page.getByTestId('emb-garment-illustration').click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/plain guide for size and position/i)).toBeVisible();

    // AND THE EMBROIDERY ITSELF SURVIVES EVERY SWITCH -- sampled on
    // `emb-garment-canvas` directly (not `plan()`'s own `emb-canvas`,
    // which only exists in the DESIGN view this test never returns to):
    // the badge's own centre (its gold inner circle -- confirmed by
    // reading it back directly before writing this assertion: rgb
    // 216,177,77, not guessed) must still read as a clearly non-neutral
    // colour after switching garments, which plain garment fabric never
    // is.
    const atBadgeCentre = await page.getByTestId('emb-garment-canvas').evaluate((c) => {
      if (!(c instanceof HTMLCanvasElement)) return [-1, -1, -1];
      const g = c.getContext('2d');
      if (g === null) return [-1, -1, -1];
      const d = g.getImageData(Math.round(c.width * 0.375), Math.round(c.height * 0.335), 1, 1).data;
      return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
    });
    const spread = Math.max(...atBadgeCentre) - Math.min(...atBadgeCentre);
    expect(spread, `the embroidered badge must still be worked at its own placement after switching garments (got rgb ${atBadgeCentre.join(',')})`)
      .toBeGreaterThan(50);
  });
});
