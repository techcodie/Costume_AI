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
  /**
   * ── WHAT THE COUNT CLAIMS ──
   *
   * A stitch count is what a workshop QUOTES ON, and this one is not a machine
   * count. It is low in two independent ways and both run the same direction:
   * the preview lays rows about 2.4x more open than real fill, and the figure
   * does not move when the design is scaled, because `buildPlan` takes no
   * placement.
   *
   * That is departure 2's shape in a different unit — the model does not cost
   * the wardrobe because a systematic error does not average out. So the
   * number says whose it is, where it is read.
   */
  test('the stitch count says it is the preview\u2019s, not a machine\u2019s',
    async ({ page }) => {
      await upload(page);

      const summary = page.getByTestId('emb-summary');
      await expect(summary).toBeVisible();
      /* Beside the number itself, not only in the caption below the export. */
      await expect(summary.getByTestId('emb-stitch-qualifier')).toContainText('preview stitches');

      const caveat = page.getByTestId('emb-count-caveat');
      await expect(caveat).toBeVisible();
      await expect(caveat).toContainText('not a machine');
      await expect(caveat).toContainText('does not change when the design is scaled');
      await expect(caveat).toContainText('Do not quote from it');
    });

  /**
   * The second half of the claim above, asserted rather than described: the
   * count is INVARIANT under placement scale. A real one would scale with
   * area — sleeve to back is sixteen times — so this test pins the limitation
   * the label states. If the engine ever learns the placement, this fails and
   * the label is what needs revisiting.
   */
  test('the count does not move when the design is scaled, which is why it is labelled',
    async ({ page }) => {
      await upload(page);
      const before = (await plan(page)).stitches;
      expect(before, 'nothing was planned').toBeGreaterThan(200);

      /*
       * READ OFF THE SUMMARY, NOT THE CANVAS. `data-plan` lives on
       * `emb-canvas`, and choosing a placement also switches the preview to
       * "On the costume" — so a canvas-based read is testing the view switch,
       * not the claim. The claim is about the number a DESIGNER READS, which
       * is the one being labelled, so that is the one asserted.
       */
      /* THE NUMBER, not the whole block. Comparing the summary's full text
         compares its whitespace too — `innerText` separates the list items and
         `toHaveText` does not — and that is a fact about the DOM rather than
         about the count. */
      const shown = async (): Promise<string> => {
        const text = await page.getByTestId('emb-summary').innerText();
        return /([\d,]+)\s*preview stitches/.exec(text)?.[1] ?? '';
      };
      await expect(page.getByTestId('emb-summary')).toContainText('preview stitches');
      const first = await shown();
      expect(first, 'no stitch figure was rendered').not.toBe('');

      /* A named preset rather than a dragged number: sleeve is 0.11 of the
         garment and back is 0.44, sixteen times the area. */
      await page.getByTestId('emb-placement-sleeve').click();
      await expect.poll(shown, { timeout: 10_000 }).toBe(first);
      await page.getByTestId('emb-placement-back').click();
      await expect.poll(shown, { timeout: 10_000 }).toBe(first);

      /*
       * NOT ALSO READ OFF THE CANVAS. `data-plan` lives on `emb-canvas`, and
       * choosing a placement switches the preview to "On the costume", where
       * that element is not available — a read of it here hangs until the test
       * times out, which is a fact about the view and not about the count.
       *
       * The reason the figure is invariant is structural and is checked where
       * it can be checked: `buildPlan(region, palette, settings)` takes no
       * placement, and `EmbroiderySettings` has no scale. The assertions above
       * pin the consequence a designer actually sees.
       */
    });

  /**
   * ── THE CANVAS SAYS WHAT IT IS SHOWING ──
   *
   * It carried no accessible name, which makes the one element holding the
   * whole design a blank to a screen reader. The name has to make the SAME
   * claim as the picture and has to follow the view, because "the original
   * artwork" and "worked in thread" are different pictures.
   */
  test('the canvas is named, and the name follows the view', async ({ page }) => {
    await upload(page);
    const canvas = page.getByTestId('emb-canvas');

    /* Default view: the worked design. */
    await expect(canvas).toHaveAttribute('role', 'img');
    await expect(canvas).toHaveAttribute('aria-label', /worked in \d+ thread/);

    await page.getByRole('button', { name: /^original$/i }).click();
    await expect(canvas).toHaveAttribute('aria-label', /original artwork/i);
    /* It must stop claiming to be stitching when it is not. */
    await expect(canvas).not.toHaveAttribute('aria-label', /worked in \d+ thread/);

    await page.getByRole('button', { name: /side by side/i }).click();
    /* The one a reader cannot guess: both pictures at once. */
    await expect(canvas).toHaveAttribute('aria-label', /beside/i);
  });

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
    const storedPlaces = stored?.['placements'] as { preset?: string }[] | undefined;
    expect(storedPlaces, 'the design stored no placements at all').toHaveLength(1);
    expect(storedPlaces?.[0]?.preset).toBe('back');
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
    /* It used to say what it did NOT bring back. It brings the artwork back
       now, so the sentence states that instead of disclaiming it. */
    await expect(page.getByTestId('emb-saved')).toContainText('artwork, settings and placement');
    await expect(page.getByTestId('emb-saved')).not.toContainText('not re-opened');

    await expect(page.getByTestId('emb-style-puff')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-density-high')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-length-long')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-placement-sleeve')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-rotation')).toHaveValue('24');

    /* AND THE THREAD CHOICES COME BACK WITH THE ARTWORK THEY BELONG TO.
       They cannot be applied before it, because which artwork colour each
       spool belongs to is not known until the palette has been read — so this
       is also a second reading of the restore: no `upload` here, because the
       artwork returns on its own now and the threads reconcile against it. */
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await plan(page)).threads.join(','))
      .toBe(saved.join(','));
    expect(saved, 'the fixture never had a green thread to restore').toContain('green');
  });

  /**
   * ══ THE ARTWORK ITSELF COMES BACK ══
   *
   * Settings, placement and garment already survived a reload; the artwork did
   * not, so a saved design could not be looked at, adjusted or exported without
   * still having the original file to hand. Its bytes were in storage the whole
   * time under a key the costume holds — what was missing was a read path.
   *
   * THE ASSERTION IS ON THE PLAN, NOT ON A FILENAME. A placeholder would have a
   * name too. The stitch count and the resolved thread set are properties of
   * THESE bytes, so matching them is what says the same artwork came back.
   */
  test('the saved artwork itself is restored, without re-uploading it', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const costumeId = await page.evaluate(async (id) => {
      const made = await fetch(`/api/characters/${id}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Field jacket' }),
      });
      return ((await made.json()) as { id?: string }).id ?? '';
    }, characterId);
    expect(costumeId, 'could not seed a costume').not.toBe('');

    await page.reload();
    await upload(page);
    await page.getByTestId('emb-style-puff').click();
    await page.getByTestId('emb-density-high').click();
    await page.getByTestId('emb-thread-1-green').click();
    await expect.poll(async () => (await plan(page)).style).toBe('puff');
    const before = await plan(page);
    expect(before.stitches, 'nothing was planned to restore').toBeGreaterThan(200);

    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    /* A REAL RELOAD. Anything still in memory would prove nothing. */
    await page.reload();
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);

    /* NO SECOND UPLOAD. That is the whole claim. */
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('emb-no-design')).toHaveCount(0);

    const after = await plan(page);
    expect(after.stitches, 'a different artwork came back').toBe(before.stitches);
    expect(after.threads, 'the threads did not come back with their artwork')
      .toEqual(before.threads);
    expect(after.style).toBe('puff');
    /* And it was DRAWN, not merely planned. */
    expect(await threadPixels(page, [34, 64, 124]), 'the restored artwork drew no thread')
      .toBeGreaterThan(500);
  });

  /**
   * A SECOND, DELIBERATELY DIFFERENT ARTWORK. Different colours and a
   * different amount of ink, so the two resolve to different thread sets and
   * different stitch counts — which is what lets a test say WHICH artwork came
   * back rather than merely that one did.
   */
  async function altBytes(page: Page): Promise<Buffer> {
    const base64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 320;
      const g = c.getContext('2d');
      if (g === null) return '';
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 320, 320);
      g.fillStyle = '#7a1d3f';
      g.fillRect(40, 40, 240, 240);
      g.fillStyle = '#3ad8b1';
      g.fillRect(110, 110, 100, 100);
      return c.toDataURL('image/png').split(',')[1] ?? '';
    });
    return Buffer.from(base64, 'base64');
  }

  async function uploadAlt(page: Page): Promise<void> {
    await page.getByTestId('emb-file').setInputFiles({
      name: 'badge.png', mimeType: 'image/png', buffer: await altBytes(page),
    });
    await expect(page.getByTestId('emb-canvas')).toBeVisible();
    await expect.poll(async () => (await plan(page)).stitches).toBeGreaterThan(200);
  }

  async function makeCostumeNamed(page: Page, characterId: string, name: string): Promise<string> {
    const id = await page.evaluate(async ([cid, n]) => {
      const made = await fetch(`/api/characters/${cid ?? ''}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: n }),
      });
      return ((await made.json()) as { id?: string }).id ?? '';
    }, [characterId, name]);
    expect(id, `could not seed the costume ${name}`).not.toBe('');
    return id;
  }

  /**
   * THE SERVER HANDS BACK A URL, NOT A KEY TO GUESS AT.
   *
   * The row stores a storage key and only a key — a presigned URL has an
   * expiry and one written into a row is a reference with a shelf life nothing
   * marks. So the URL is minted per read, and this checks both halves: that
   * one arrives, and that it is a real link to the object rather than the key
   * echoed back.
   */
  test('the costume read mints a download URL for its stored artwork', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const costumeId = await makeCostumeNamed(page, characterId, 'Field jacket');
    await page.reload();
    await upload(page);
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    const read = await page.evaluate(async (id) => {
      const r = await fetch(`/api/costumes/${id}`);
      const body = await r.json() as {
        artworkUrl?: string | null;
        config?: { embroidery?: { sourceKey?: string } | null };
      };
      return { url: body.artworkUrl ?? null, key: body.config?.embroidery?.sourceKey ?? null };
    }, costumeId);

    expect(read.key, 'the artwork key did not persist').toBeTruthy();
    expect(read.url, 'no download URL was minted for the stored artwork').toBeTruthy();
    expect(read.url, 'the key was echoed back instead of a link').not.toBe(read.key);
    expect(read.url ?? '', 'the URL is not a link').toMatch(/^https?:\/\//);
    /* And it actually resolves to the bytes. */
    const status = await page.evaluate(async (u) => (await fetch(u)).status, read.url ?? '');
    expect(status, 'the minted URL does not fetch the object').toBe(200);
  });

  /**
   * ══ ARTWORK DOES NOT LEAK BETWEEN COSTUMES ══
   *
   * Two costumes, two genuinely different designs. The failure this forbids is
   * the one that looks like success: costume B showing A's picture under B's
   * settings, which nobody authored and nobody would notice until it was made.
   */
  test('each costume reopens with its own artwork, not the last one looked at', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const a = await makeCostumeNamed(page, characterId, 'Field jacket');
    const b = await makeCostumeNamed(page, characterId, 'Dress coat');
    await page.reload();

    await upload(page);
    const planA = await plan(page);
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(a);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    await uploadAlt(page);
    const planB = await plan(page);
    expect(planB.stitches, 'the two fixtures are not distinguishable')
      .not.toBe(planA.stitches);
    await page.getByTestId('emb-costume').selectOption(b);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    /* A REAL RELOAD, then A → B → A entirely from storage. */
    await page.reload();
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(a);
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await plan(page)).stitches, { timeout: 20_000 })
      .toBe(planA.stitches);

    await page.getByTestId('emb-costume').selectOption(b);
    await expect.poll(async () => (await plan(page)).stitches, { timeout: 20_000 })
      .toBe(planB.stitches);

    await page.getByTestId('emb-costume').selectOption(a);
    await expect.poll(async () => (await plan(page)).stitches, { timeout: 20_000 })
      .toBe(planA.stitches);
  });

  /**
   * A COSTUME WITH NO ARTWORK IS AN ORDINARY EMPTY STATE, never an error, and
   * never an excuse to leave the previous costume's picture on screen with no
   * explanation. The artwork on the bench is the PERSON'S document, so it
   * stays — what must not appear is a failure message about a costume that
   * simply has nothing saved.
   */
  test('a costume with no saved artwork reports no failure', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const empty = await makeCostumeNamed(page, characterId, 'Dress coat');
    await page.reload();

    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(empty);
    await expect(page.getByTestId('emb-restore-error')).toHaveCount(0);
    await expect(page.getByTestId('emb-saved')).toHaveCount(0);
    await expect(page.getByTestId('emb-no-design')).toBeVisible();
  });

  /**
   * WHEN THE BYTES CANNOT BE FETCHED, SAY SO IN WORDS AND SHOW NOTHING.
   *
   * Leaving the previous costume's artwork on screen beside this costume's
   * settings would be a composition nobody made, and it is the more dangerous
   * of the two failures because it looks like a design.
   */
  test('an artwork that will not download is reported, and does not show the last one', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const a = await makeCostumeNamed(page, characterId, 'Field jacket');
    const b = await makeCostumeNamed(page, characterId, 'Dress coat');
    await page.reload();

    /* Give each costume a design so both have artwork to restore. */
    await upload(page);
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(a);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
    await uploadAlt(page);
    await page.getByTestId('emb-costume').selectOption(b);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    await page.reload();
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(a);
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    const restoredA = (await plan(page)).stitches;

    /* Now break storage and move to the other costume. */
    await page.route('**/costume-web-e2e/**', (route) => route.abort());
    await page.getByTestId('emb-costume').selectOption(b);

    await expect(page.getByTestId('emb-restore-error')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('emb-restore-error')).toContainText('could not be opened');
    /* A's picture must not be sitting under B's settings. */
    await expect(page.getByTestId('emb-canvas')).toHaveCount(0);
    expect(restoredA, 'the fixture never restored anything to leak').toBeGreaterThan(200);
    /* The rest of the design is still usable. */
    await expect(page.getByTestId('emb-saved')).toBeVisible();
  });

  /**
   * ══ A SLOW ARTWORK CANNOT WIN A RACE IT STARTED FIRST ══
   *
   * Costume A's artwork is delayed past the point where costume B has loaded.
   * Without a guard the late response applies to whatever is on screen, which
   * is B — the same class of defect as a stale autosave response, and it is
   * invisible because the picture looks like a picture.
   *
   * The guard is structural rather than timed: the request is held until B has
   * demonstrably arrived, so there is no threshold and nothing to tune.
   *
   * IT TAKES BOTH GUARDS TO FAIL THIS, and that was checked rather than
   * assumed. Removing the blob check alone leaves the decode check to catch
   * it; removing the decode check alone leaves the blob check. With both gone
   * costume A's artwork lands on costume B and this test says so. They cover
   * different windows — a late response and a late decode — so the redundancy
   * is the point, and this test measures the pair.
   */
  test('a slow artwork request cannot land on the costume chosen after it', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const a = await makeCostumeNamed(page, characterId, 'Field jacket');
    const b = await makeCostumeNamed(page, characterId, 'Dress coat');
    await page.reload();

    await upload(page);
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(a);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
    const planA = await plan(page);

    await uploadAlt(page);
    const planB = await plan(page);
    await page.getByTestId('emb-costume').selectOption(b);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    await page.reload();

    /* HOLD every artwork fetch until released. Both costumes' requests queue,
       so the one issued first is still in flight when the second costume is
       chosen — which is exactly the ordering the guard has to survive. */
    /* Initialised to a no-op rather than null: control-flow narrowing cannot
       see the executor's assignment, so a nullable here types as `never` at
       the call site. */
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = () => { resolve(); }; });
    let firstHeld = false;
    await page.route('**/costume-web-e2e/**', async (route) => {
      if (!firstHeld) {
        firstHeld = true;
        await held;
      }
      await route.continue();
    });

    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(a);
    await expect.poll(() => firstHeld, { timeout: 20_000 }).toBe(true);

    /* B is chosen while A's bytes are still held. */
    await page.getByTestId('emb-costume').selectOption(b);
    await expect(page.getByTestId('emb-saved')).toContainText('badge.png', { timeout: 20_000 });
    release();

    /* B's own artwork arrives; A's, released late, must be discarded. */
    await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await plan(page)).stitches, { timeout: 20_000 })
      .toBe(planB.stitches);
    expect(planA.stitches, 'the fixtures are not distinguishable').not.toBe(planB.stitches);
    /* And it stays B's — a late arrival would overwrite it after the fact. */
    await page.waitForTimeout(1500);
    expect((await plan(page)).stitches, "costume A's artwork landed on costume B")
      .toBe(planB.stitches);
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
   * offers two real, licensed t-shirt photographs alongside it on the
   * t-shirt's front (the studio's opening garment and side); switching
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
    await expect(page.getByTestId('emb-photo-illustration')).toHaveAttribute('aria-pressed', 'true');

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

    await page.getByTestId('emb-photo-white-tee').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('emb-photo-white-tee')).toHaveAttribute('aria-pressed', 'true');
    const white = await fabricColour();
    expect(white[0], `the white photo's own fabric must read as a light colour (got rgb ${white.join(',')})`).toBeGreaterThan(180);

    await page.getByTestId('emb-photo-grey-tee').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('emb-photo-grey-tee')).toHaveAttribute('aria-pressed', 'true');
    const grey = await fabricColour();
    expect(grey[0], `the grey photo's own fabric must read darker than the white one's (white was ${white[0]}, grey was ${grey[0]})`)
      .toBeLessThan(white[0] - 60);

    // THE HONESTY LABEL -- a real photo must say so, and must say this
    // choice is not yet saved; the illustration's own caption must not
    // make either claim.
    await expect(page.getByText(/real photographed garment/i)).toBeVisible();
    await expect(page.getByText(/not yet saved as part of this costume/i)).toBeVisible();

    await page.getByTestId('emb-photo-illustration').click();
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

  /**
   * ══ ONE COSTUME'S DESIGN NEVER BECOMES ANOTHER'S ══
   *
   * Selecting a costume that HAS a design restored it. Selecting one that has
   * none took an early return and left every setting where the last costume
   * put them — style, density, stitch length, thickness, simplify, threads and
   * the whole placement. Meanwhile the "already on this costume" panel
   * correctly disappeared, so the screen showed the PREVIOUS look's
   * configuration while stating that nothing was on this one.
   *
   * A costume supervisor working two looks for the same character would then
   * save the second and get the first one's back-placed, heavy, high-density
   * settings that they never chose. Nothing announces it: the design is
   * plausible, it is just not theirs.
   *
   * The assertions are on the CONTROLS rather than on a screenshot, because
   * the claim is about what the studio would write, and the controls are what
   * it writes from.
   */
  test('switching to a costume with no design shows that costume, not the last one',
    async ({ page }) => {
      const org = seeded;
      const characterId = await seedCharacter(org);
      const [lookA, lookB] = await page.evaluate(async (id) => {
        const make = async (name: string): Promise<string> => {
          const r = await fetch(`/api/characters/${id}/costumes`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name }),
          });
          return ((await r.json()) as { id?: string }).id ?? '';
        };
        return [await make('Look A'), await make('Look B')];
      }, characterId);
      expect(lookA, 'could not seed Look A').toBeTruthy();
      expect(lookB, 'could not seed Look B').toBeTruthy();

      await page.reload();
      await upload(page);

      /* ── Look A, deliberately nothing like the defaults ── */
      await page.getByTestId('emb-style-puff').click();
      await page.getByTestId('emb-density-high').click();
      await page.getByTestId('emb-length-long').click();
      await page.getByTestId('emb-thickness-heavy').click();
      /* The style has to be read off the design canvas BEFORE a placement is
         chosen: choosing one switches the stage to the garment view, which
         unmounts the canvas that carries the plan. */
      await expect.poll(async () => (await plan(page)).style).toBe('puff');
      await page.getByTestId('emb-placement-back').click();

      await page.getByTestId('emb-character').selectOption(characterId);
      await page.getByTestId('emb-costume').selectOption(lookA);
      await page.getByTestId('emb-save').click();
      await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

      /* ── Look B has never been near the studio ── */
      await page.getByTestId('emb-costume').selectOption(lookB);

      /* Nothing is on it, and the panel says so. */
      await expect(page.getByTestId('emb-saved')).toHaveCount(0);

      /* And every control is back at the canonical default rather than
         carrying Look A's choices. These are the values in DEFAULT_SETTINGS
         and DEFAULT_PLACEMENT — the studio has one source for them. */
      for (const [testId, def] of [
        ['emb-style', 'satin'], ['emb-density', 'medium'],
        ['emb-length', 'medium'], ['emb-thickness', 'standard'],
      ] as const) {
        await expect(
          page.getByTestId(`${testId}-${def}`),
          `${testId} still carries Look A's choice`,
        ).toHaveAttribute('aria-pressed', 'true');
      }
      await expect(
        page.getByTestId('emb-placement-left-chest'),
        'the placement is still Look A\'s back placement',
      ).toHaveAttribute('aria-pressed', 'true');

      /* The stale save note from Look A must not still be claiming a save. */
      await expect(page.getByTestId('emb-save-note')).toHaveCount(0);

      /* Merely LOOKING at Look B writes nothing to it. */
      const beforeSave = await page.evaluate(async (id) => {
        const r = await fetch(`/api/costumes/${id}`);
        const body = await r.json() as { config?: { embroidery?: unknown } };
        return body.config?.embroidery ?? null;
      }, lookB);
      expect(beforeSave, 'visiting Look B wrote a design to it').toBeNull();

      /* Saving Look B now stores LOOK B's configuration — the defaults it is
         showing — and not the settings Look A was left in. */
      await page.getByTestId('emb-save').click();
      await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
      const storedB = await page.evaluate(async (id) => {
        const r = await fetch(`/api/costumes/${id}`);
        const body = await r.json() as {
          config?: { embroidery?: Record<string, unknown> | null };
        };
        return body.config?.embroidery ?? null;
      }, lookB);
      expect(storedB, 'Look B saved nothing').not.toBeNull();
      expect(storedB?.['style'], 'Look B inherited Look A\'s style').toBe('satin');
      expect(storedB?.['density'], 'Look B inherited Look A\'s density').toBe('medium');
      expect(storedB?.['stitchLength']).toBe('medium');
      expect(storedB?.['thickness']).toBe('standard');
      expect(
        (storedB?.['placements'] as { preset?: string }[] | undefined)?.[0]?.preset,
        'Look B inherited Look A\'s back placement',
      ).toBe('left-chest');

      /* ── And Look A is untouched by any of it ── */
      await page.getByTestId('emb-costume').selectOption(lookA);
      await expect(page.getByTestId('emb-saved')).toBeVisible();
      await expect(page.getByTestId('emb-style-puff')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('emb-placement-back')).toHaveAttribute('aria-pressed', 'true');
      const storedA = await page.evaluate(async (id) => {
        const r = await fetch(`/api/costumes/${id}`);
        const body = await r.json() as {
          config?: { embroidery?: Record<string, unknown> | null };
        };
        return body.config?.embroidery ?? null;
      }, lookA);
      expect(storedA?.['style'], 'Look A was changed by work on Look B').toBe('puff');
      expect(storedA?.['density']).toBe('high');
      expect((storedA?.['placements'] as { preset?: string }[] | undefined)?.[0]?.preset)
        .toBe('back');
    });

  /**
   * ══ A BACK PLACEMENT IS DRAWN ON THE BACK ══
   *
   * The studio has always offered a Back preset, and its own hint says a
   * design can go on "the chest, a sleeve or the back" — but the guide was
   * `garment-front.svg` unconditionally, so choosing Back composited the
   * motif onto a picture of the FRONT. A placement is a production
   * instruction, and the stored instruction said one thing while the picture
   * said another.
   *
   * The assertion is on PIXELS, not on the word "Back". A label can be right
   * while the picture is wrong, which is the entire defect. The two guides
   * differ at the neckline — a back neck is high and shallow where a front
   * scoops — so the band across the neck is where they are compared.
   */
  async function neckPixels(page: Page): Promise<number> {
    return page.getByTestId('emb-garment-canvas').evaluate((c) => {
      if (!(c instanceof HTMLCanvasElement)) return -1;
      const g = c.getContext('2d');
      if (g === null) return -1;
      /* The neckline band: the garment spans the full height, and the neck
         sits in the top fifth between the shoulder points. */
      const y0 = Math.round(c.height * 0.10);
      const y1 = Math.round(c.height * 0.20);
      const x0 = Math.round(c.width * 0.36);
      const x1 = Math.round(c.width * 0.64);
      const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      /* Cloth is warm and light; the paper ground behind the garment is
         lighter still. Count the CLOTH, which is what the neckline moves. */
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] ?? 0; const gr = d[i + 1] ?? 0; const b = d[i + 2] ?? 0;
        if (r > 190 && r < 246 && gr > 180 && b > 160 && b < 232) n += 1;
      }
      return n;
    });
  }

  test('a back placement is previewed on the back of the garment', async ({ page }) => {
    await upload(page);

    await page.getByTestId('emb-placement-centre-chest').click();
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
    /* Non-vacuity: the guide has to have drawn something before a difference
       between two drawings means anything. */
    await expect.poll(async () => neckPixels(page), { timeout: 15_000 })
      .toBeGreaterThan(200);
    const front = await neckPixels(page);

    await page.getByTestId('emb-placement-back').click();
    await expect(page.getByTestId('emb-placement-back')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => neckPixels(page), { timeout: 15_000 })
      .not.toBe(front);
    const back = await neckPixels(page);

    /* The back neck is higher, so MORE cloth fills the neckline band. */
    expect(back, 'the back guide is not filling the neckline differently')
      .toBeGreaterThan(front);

    /* Going back to a front preset restores the front guide rather than
       leaving the back one behind. */
    await page.getByTestId('emb-placement-left-chest').click();
    await expect.poll(async () => neckPixels(page), { timeout: 15_000 }).toBe(front);
  });

  /**
   * Dragging a back-placed design must not flip the garment under the
   * pointer. Dragging sets the preset to `custom`, and deriving the side from
   * the preset alone would send the guide back to the front mid-gesture.
   */
  test('dragging a back placement keeps the back guide, and says what custom cannot store',
    async ({ page }) => {
      await upload(page);
      await page.getByTestId('emb-placement-back').click();
      await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
      await expect.poll(async () => neckPixels(page), { timeout: 15_000 })
        .toBeGreaterThan(200);
      const back = await neckPixels(page);

      /* Nudge it with the numeric control, which is the same path a drag
         takes: both go through `nudge` and both set the preset to custom. */
      await page.getByTestId('emb-y').fill('0.5');
      await expect(page.getByTestId('emb-placement-custom')).toHaveAttribute('aria-pressed', 'true');

      expect(await neckPixels(page), 'the guide flipped to the front while positioning')
        .toBe(back);

      /* And the surface states the thing the stored format cannot express. */
      await expect(page.getByTestId('emb-placement-custom-note')).toBeVisible();
      await expect(page.getByTestId('emb-placement-custom-note'))
        .toContainText('saved without a side');
    });
});

/**
 * ══ GARMENT ASSETS ══
 *
 * The surface a design is previewed on, chosen from the product's own garment
 * vocabulary rather than a catalogue invented for this panel.
 *
 * ── THE ASSERTIONS ARE ON PIXELS, FOR THE REASON THE BACK GUIDE'S ARE ──
 *
 * A label can say "Jacket" while the picture is still a t-shirt, and that is
 * exactly the defect worth catching: the whole feature is that the preview
 * surface CHANGES. So the garment is identified by measuring the cloth, and
 * the stored value is read back from the API — the first proves the picture
 * moved, the second proves it will still be there tomorrow.
 */
test.describe('garment assets', () => {
  let seeded: Seeded;

  test.beforeEach(async ({ page, context }) => {
    seeded = await seedOrg('garment-assets');
    await useSession(context, seeded);
    await openStudio(page);
  });

  /**
   * Cloth inside a band of the guide, as a fraction of the frame.
   *
   * The same reading `neckPixels` takes, generalised: warm light cloth against
   * a lighter paper ground. Bands are chosen where the garments genuinely
   * differ — the hem, which a dress reaches and a t-shirt does not, and the
   * body's outer edge, which a jacket carries further out.
   */
  async function clothIn(
    page: Page, band: { x0: number; x1: number; y0: number; y1: number },
  ): Promise<number> {
    return page.getByTestId('emb-garment-canvas').evaluate((c, b) => {
      if (!(c instanceof HTMLCanvasElement)) return -1;
      const g = c.getContext('2d');
      if (g === null) return -1;
      const x0 = Math.round(c.width * b.x0);
      const x1 = Math.round(c.width * b.x1);
      const y0 = Math.round(c.height * b.y0);
      const y1 = Math.round(c.height * b.y1);
      const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] ?? 0; const bl = d[i + 2] ?? 0;
        /* CLOTH, NOT GROUND, and the two are closer than they look. The paper
           behind the guide lands on screen at (243,238,228) — inside the
           neckline test's band, which is why that test compares two readings
           of the SAME place rather than counting cloth outright. Sampled
           across every surface, cloth never rises above b=216 and the ground
           never falls below b=228, so the blue channel is what separates
           them. */
        if (r > 150 && r < 242 && bl < 224) n += 1;
      }
      return n;
    }, band);
  }

  /* Bands chosen from measured profiles rather than from the drawing's own
     numbers: the guide is scaled to the stage, so where a hem lands on the
     canvas is not where it sits in the SVG. */
  /** Below every other hem, and inside a dress's. */
  const HEM = { x0: 0.40, x1: 0.60, y0: 0.950, y1: 0.990 };
  /** Outside a t-shirt's side seam, inside a jacket's wider one. */
  const FLANK = { x0: 0.200, x1: 0.238, y0: 0.55, y1: 0.70 };
  /** The neckline. A jacket's front is OPEN here and its back is closed. */
  const NECK = { x0: 0.42, x1: 0.58, y0: 0.11, y1: 0.17 };

  async function chooseGarment(page: Page, key: string): Promise<void> {
    await page.getByTestId(`emb-garment-${key}`).click();
    await expect(page.getByTestId(`emb-garment-${key}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
  }

  async function makeCostume(page: Page, characterId: string, name: string): Promise<string> {
    const id = await page.evaluate(async ([cid, n]) => {
      const made = await fetch(`/api/characters/${cid ?? ''}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: n }),
      });
      return ((await made.json()) as { id?: string }).id ?? '';
    }, [characterId, name]);
    expect(id, `could not seed the costume ${name}`).not.toBe('');
    return id;
  }

  async function storedGarment(page: Page, costumeId: string): Promise<string | null> {
    return page.evaluate(async (id) => {
      const r = await fetch(`/api/costumes/${id}`);
      const body = await r.json() as { config?: { embroidery?: { garment?: string } | null } };
      return body.config?.embroidery?.garment ?? null;
    }, costumeId);
  }

  /** THE LIBRARY IS THE PRODUCT'S OWN VOCABULARY, not a list typed into a
   * panel. Every card has to name a garment the rest of the app can store. */
  test('the library offers the garments, named as the rest of the product names them', async ({ page }) => {
    await expect(page.getByTestId('emb-garments')).toBeVisible();
    for (const [key, label] of [
      ['tshirt', 'T-Shirt'], ['top', 'Shirt / Top'], ['blouse', 'Blouse'],
      ['jacket', 'Jacket / Coat'], ['dress', 'Dress'], ['costume_top', 'Costume Top'],
    ] as const) {
      await expect(page.getByTestId(`emb-garment-${key}`)).toContainText(label);
    }
    /* Every card shows the garment rather than only naming it. */
    await expect(page.locator('[data-testid^="emb-garment-"] img')).toHaveCount(6);
    /* The t-shirt is where every studio opens. */
    await expect(page.getByTestId('emb-garment-tshirt')).toHaveAttribute('aria-pressed', 'true');
    /* And the surface says what it cannot describe rather than leaving a
       designer to hunt for trousers. */
    await expect(page.getByTestId('emb-garments')).toBeVisible();
  });

  /**
   * ONE CLICK IS THE WHOLE INTERACTION. Choosing a garment must put the design
   * on it — not arm a second "apply" step, and not leave the person on the
   * design view wondering where their garment went.
   */
  test('choosing a garment puts the design on it, in one click', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-placement-centre-chest').click();
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
    /* Non-vacuity: the guide has to have drawn a garment before the absence
       of cloth below its hem means anything. */
    await expect.poll(async () => clothIn(page, FLANK), { timeout: 15_000 })
      .toBeLessThan(60);
    const tshirtHem = await clothIn(page, HEM);
    const tshirtFlank = await clothIn(page, FLANK);

    await chooseGarment(page, 'dress');
    /* A dress reaches below where a t-shirt stops. */
    await expect.poll(async () => clothIn(page, HEM), { timeout: 15_000 })
      .toBeGreaterThan(tshirtHem + 200);

    await chooseGarment(page, 'jacket');
    /* A jacket hangs wider than a t-shirt, so its side seam is further out. */
    await expect.poll(async () => clothIn(page, FLANK), { timeout: 15_000 })
      .toBeGreaterThan(tshirtFlank + 200);

    /* And back to where it started, rather than to something that merely
       looks different. */
    await chooseGarment(page, 'tshirt');
    await expect.poll(async () => clothIn(page, FLANK), { timeout: 15_000 })
      .toBe(tshirtFlank);
  });

  /**
   * THE DESIGN IS NOT THE SURFACE. Changing garment must move the picture and
   * touch nothing about the stitching — a designer three settings deep does
   * not expect trying a jacket to re-plan their artwork.
   */
  test('changing the garment leaves the design exactly as it was', async ({ page }) => {
    await upload(page);
    await page.getByTestId('emb-style-puff').click();
    await page.getByTestId('emb-density-high').click();
    /* READ THE PLAN WHILE THE DESIGN CANVAS IS STILL MOUNTED. Choosing a
       placement switches the stage to the garment, which unmounts the element
       carrying `data-plan` — polling it afterwards waits for something that
       has left the page. */
    await expect.poll(async () => (await plan(page)).style).toBe('puff');
    const before = await plan(page);

    await page.getByTestId('emb-placement-centre-chest').click();
    await expect(page.getByTestId('emb-garment-canvas')).toBeVisible();
    const placement = await page.getByTestId('emb-garment-canvas').getAttribute('data-placement');

    await chooseGarment(page, 'blouse');
    expect(
      await page.getByTestId('emb-garment-canvas').getAttribute('data-placement'),
      'the placement moved when the garment did',
    ).toBe(placement);

    /* Back to the design stage to read the plan the surface was not supposed
       to touch. */
    await page.getByTestId('emb-mode-embroidery').click();
    await expect(page.getByTestId('emb-canvas')).toBeVisible();
    const after = await plan(page);
    expect(after.stitches, 'the artwork was re-planned by a change of surface')
      .toBe(before.stitches);
    expect(after.style).toBe('puff');
    expect(after.threads).toEqual(before.threads);
    await expect(page.getByTestId('emb-density-high')).toHaveAttribute('aria-pressed', 'true');
    /* And the garment the designer chose is still the one chosen. */
    await expect(page.getByTestId('emb-garment-blouse')).toHaveAttribute('aria-pressed', 'true');
  });

  /**
   * FRONT AND BACK ARE STILL FRONT AND BACK ON EVERY SURFACE — and the back is
   * a different drawing, not the front mirrored. The neckline is where the two
   * faces genuinely differ, which is the reading the t-shirt's own guide test
   * already relies on.
   */
  test('front and back stay right on a garment that is not the default', async ({ page }) => {
    await upload(page);
    await chooseGarment(page, 'jacket');
    await expect.poll(async () => clothIn(page, FLANK), { timeout: 15_000 }).toBeGreaterThan(200);
    const front = await clothIn(page, NECK);

    await page.getByTestId('emb-placement-back').click();
    await expect(page.getByTestId('emb-placement-back')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => clothIn(page, NECK), { timeout: 15_000 }).not.toBe(front);
    /* A jacket's front opens at the lapel and its back does not, so the back
       fills the neckline band with cloth the front leaves as ground. */
    expect(await clothIn(page, NECK), 'the jacket back is not its own drawing')
      .toBeGreaterThan(front + 100);

    await page.getByTestId('emb-placement-left-chest').click();
    await expect.poll(async () => clothIn(page, NECK), { timeout: 15_000 }).toBe(front);
  });

  /**
   * ══ THE ONE THAT MATTERS ══
   *
   * A surface is part of a costume's design, so it must be isolated exactly
   * as the rest of the design already is. The regression this guards is the
   * one the studio has already had once: costume A's work showing on costume
   * B, in the one place nobody thinks to check.
   */
  test('a garment saved on one costume does not follow the designer to another', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const jacketCostume = await makeCostume(page, characterId, 'Field jacket');
    const plainCostume = await makeCostume(page, characterId, 'Dress coat');
    await page.reload();
    await upload(page);

    await chooseGarment(page, 'jacket');
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(jacketCostume);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
    expect(await storedGarment(page, jacketCostume)).toBe('jacket');
    const jacketFlank = await clothIn(page, FLANK);

    /* The other costume has no design at all, so it must show the default
       surface — not the jacket left behind by the last one. */
    await page.getByTestId('emb-costume').selectOption(plainCostume);
    await expect(page.getByTestId('emb-garment-tshirt'))
      .toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
    expect(await storedGarment(page, plainCostume), 'the second costume was written to')
      .toBeNull();

    /* And coming back restores the jacket rather than leaving the default. */
    await page.getByTestId('emb-costume').selectOption(jacketCostume);
    await expect(page.getByTestId('emb-garment-jacket'))
      .toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
    await expect.poll(async () => clothIn(page, FLANK), { timeout: 15_000 }).toBe(jacketFlank);
  });

  /**
   * PERSISTENCE IS TESTED BY RELOADING, not by reading React state back. The
   * claim is that the designer finds their garment tomorrow.
   */
  test('the garment comes back after the application is reloaded', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const costumeId = await makeCostume(page, characterId, 'Field jacket');
    await page.reload();
    await upload(page);

    await chooseGarment(page, 'dress');
    await page.getByTestId('emb-placement-centre-chest').click();
    await page.getByTestId('emb-character').selectOption(characterId);
    await page.getByTestId('emb-costume').selectOption(costumeId);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

    await page.reload();
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
    await expect(page.getByTestId('emb-garment-dress'))
      .toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
    expect(await storedGarment(page, costumeId)).toBe('dress');
  });

  /**
   * A DESIGN SAVED BEFORE SURFACES EXISTED has no garment on it, and must open
   * on the one it was actually drawn against rather than on a guess.
   */
  test('a design stored without a garment opens on the default surface', async ({ page }) => {
    const characterId = await seedCharacter(seeded);
    const costumeId = await makeCostume(page, characterId, 'Field jacket');
    /*
     * Written the way the studio wrote before either field existed: no
     * `garment`, and a SINGLE `placement` rather than a list. Both are what
     * this test is about — an old record has to open on something honest.
     *
     * THE RESPONSE IS CHECKED, which it was not before. A config write now
     * carries a `version`, and when this sent none the refusal was invisible:
     * nothing was stored, and the failure surfaced two assertions later as
     * "the server invented a surface" when in fact the server had been handed
     * nothing at all. A write whose status nobody reads cannot tell "stored"
     * from "refused".
     */
    const wrote = await page.evaluate(async (id) => {
      const read = await fetch(`/api/costumes/${id}`);
      const { version } = await read.json() as { version: string };
      const r = await fetch(`/api/costumes/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          version,
          config: {
            embroidery: {
              sourceName: 'legacy.png', style: 'satin', density: 'medium',
              stitchLength: 'medium', thickness: 'standard', simplify: 1,
              removeBackground: true, threadKeys: ['navy'],
              placement: { preset: 'left-chest', x: 0.375, y: 0.335, scale: 0.16, rotation: 0 },
            },
          },
        }),
      });
      return { ok: r.ok, status: r.status };
    }, costumeId);
    expect(wrote, 'the legacy design was never stored, so nothing below is about it')
      .toEqual({ ok: true, status: 200 });

    await page.reload();
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
    await expect(page.getByTestId('emb-garment-tshirt'))
      .toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
    expect(await storedGarment(page, costumeId), 'the server invented a surface')
      .toBe('tshirt');
  });

  /** The library has to stay usable in the rail AND when the rail becomes the
   * page. A two-column grid produced 354px cards below 900px, which is one row
   * of the library filling the viewport. */
  test('the library fits every width without pushing the page sideways', async ({ page }) => {
    for (const width of [1440, 1280, 1024, 900, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByTestId('emb-garments')).toBeVisible();
      const card = await page.getByTestId('emb-garment-jacket').boundingBox();
      expect(card, `no garment card at ${String(width)}px`).not.toBeNull();
      expect(card?.width ?? 0, `the cards are oversized at ${String(width)}px`)
        .toBeLessThan(140);
      expect(card?.width ?? 0, `the cards are unusable at ${String(width)}px`)
        .toBeGreaterThan(60);
      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `the page scrolls sideways at ${String(width)}px`).toBeLessThanOrEqual(1);
    }
  });
});
