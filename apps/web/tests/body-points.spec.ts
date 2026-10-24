/**
 * ══ THE ANATOMICAL POINT SYSTEM, PHASE 1 ══
 *
 * The claim under test is NOT "a deformation happened" — nothing here deforms
 * anything, and a test that implied otherwise would be describing a later
 * phase. It is that the BODY STATE is right: the landmarks exist and are named,
 * the paired ones know their counterparts, there is an explicit axis, the
 * coordinates are normalised, a drag moves a landmark, symmetry survives that
 * drag, the skeleton is represented rather than drawn, and an identity does not
 * change when a position does.
 *
 * ── WHY BOTH THE MODEL AND THE DRAWING ARE READ ──
 *
 * `data-points` says what the component DECIDED; a marker's own box says what
 * it DREW. They answer different questions, and a surface that decided
 * correctly and drew nothing would satisfy only the first. So the resolution
 * test asserts the pixel box moved while the model did not — which is the whole
 * of "normalised coordinates", and is a claim neither reading can make alone.
 *
 * ── AND WHY EVERY ASSERTION CARRIES A GUARD ──
 *
 * Several of these are shaped like the unfalsifiable assertions this repo has
 * been bitten by: "the partner is still the mirror" is satisfied by a partner
 * that never moved, and "every id is unchanged" is satisfied by a drag that did
 * nothing. Each therefore asserts the MOVEMENT first and the invariant second.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

/* Tall enough that the full-length 3:4 reference fits inside the stage's own
   height cap, so a landmark near the ankle is on screen rather than behind a
   scroll. The resolution test resizes deliberately; nothing else should have
   to think about it. */
test.use({ viewport: { width: 1280, height: 1120 } });

/** Exactly the landmarks Phase 1 is required to provide. Spelled out rather
 * than derived from the module under test — a list generated from the thing it
 * is checking would agree with any mistake in it. */
const REQUIRED = [
  'left-shoulder', 'right-shoulder',
  'left-upper-arm', 'right-upper-arm',
  'left-elbow', 'right-elbow',
  'left-wrist', 'right-wrist',
  'upper-bust', 'bust', 'under-bust', 'waist',
  'left-hip', 'right-hip',
  'left-thigh', 'right-thigh',
  'left-knee', 'right-knee',
  'left-ankle', 'right-ankle',
  'body-centre',
] as const;

interface ModelPoint {
  id: string;
  displayName: string;
  region: string;
  side: string;
  origin: string;
  movable: boolean;
  symmetryGroup: string | null;
  partner: string | null;
  parent: string | null;
  measurementRegion: string | null;
  x: number;
  y: number;
}

interface Model {
  centreX: number;
  symmetric: boolean;
  points: ModelPoint[];
  connections: { from: string; to: string }[];
}

async function model(page: Page): Promise<Model> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-points');
  return JSON.parse(raw ?? '{"points":[],"connections":[]}') as Model;
}

function at(m: Model, id: string): ModelPoint {
  const found = m.points.find((p) => p.id === id);
  /* Throw rather than return a default. A missing landmark that reads as
     (0, 0) is a point in the corner of the frame, indistinguishable from one
     somebody dragged there — and every assertion downstream would then be
     about a fiction. */
  if (found === undefined) throw new Error(`no such landmark in the model: ${id}`);
  return found;
}

async function openPoints(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Body points');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-points').click();
  await expect(page.getByTestId('body-point-canvas')).toBeVisible();
  /* The model is rendered with the component, but this is the FIRST TOUCH of
     content that arrives when the editor's own fetch resolves — so it waits on
     a retrying expectation rather than reading once and believing a zero. */
  await expect.poll(async () => (await model(page)).points.length).toBeGreaterThan(0);
}

/** Where a landmark is on screen, in viewport pixels. */
async function markerCentre(page: Page, id: string): Promise<{ x: number; y: number }> {
  const el = page.getByTestId(`body-point-${id}`);
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (box === null) throw new Error(`landmark ${id} has no box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Where a landmark sits WITHIN the frame, as a fraction of the frame's own box.
 *
 * Measured against the frame rather than the viewport deliberately. A viewport
 * coordinate moves when the frame is merely re-CENTRED, so asserting on one
 * would let a marker positioned in fixed pixels pass a resize test — verified
 * by sabotage: offsets hard-coded in px satisfied a viewport-relative guard and
 * failed this one.
 */
async function markerFraction(page: Page, id: string): Promise<{ x: number; y: number; frameW: number }> {
  const centre = await markerCentre(page, id);
  const frame = await page.getByTestId('body-point-frame').boundingBox();
  if (frame === null) throw new Error('no frame');
  return {
    x: (centre.x - frame.x) / frame.width,
    y: (centre.y - frame.y) / frame.height,
    frameW: frame.width,
  };
}

/**
 * Drag a landmark to a NORMALISED position.
 *
 * Expressed in model units rather than pixels so an assertion can name the
 * number it expects — "0.33" rather than "forty pixels left", which is a
 * quantity that means something different on every display.
 */
async function dragTo(page: Page, id: string, to: { x: number; y: number }): Promise<void> {
  /*
   * ── THE TARGET HAS TO BE ON SCREEN, NOT JUST THE HANDLE ──
   *
   * A pointer cannot travel to a coordinate outside the viewport: the move is
   * clamped at the edge, the drag lands SHORT, and the result looks exactly
   * like a drag that simply did not move as far as it was asked to. This test
   * failed that way the moment two rows of controls pushed the stage down and
   * put the lower half of the figure below the fold — the assertion was right
   * and the gesture never reached where it was aimed.
   *
   * So the target is brought into view before anything is measured, and every
   * box is read AFTER that scroll rather than before it.
   */
  await page.getByTestId(`body-point-${id}`).scrollIntoViewIfNeeded();
  const first = await page.getByTestId('body-point-frame').boundingBox();
  if (first === null) throw new Error('no frame');
  const viewport = page.viewportSize();
  const height = viewport === null ? 0 : viewport.height;
  const wanted = first.y + to.y * first.height;
  const margin = 40;
  if (height > 0 && (wanted > height - margin || wanted < margin)) {
    await page.evaluate((dy) => { window.scrollBy(0, dy); }, wanted - height / 2);
  }

  const from = await markerCentre(page, id);
  const frame = await page.getByTestId('body-point-frame').boundingBox();
  if (frame === null) throw new Error('no frame');
  const targetY = frame.y + to.y * frame.height;
  /* If it is STILL off screen the gesture would silently land short, so say so
     rather than producing a number nobody can trust. */
  if (height > 0 && (targetY > height || targetY < 0)) {
    throw new Error(`drag target for ${id} is off screen at y=${String(Math.round(targetY))}`);
  }
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(frame.x + to.x * frame.width, targetY, { steps: 10 });
  await page.mouse.up();
}

test.describe('the anatomical point system', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-points'));
  });

  test('every required landmark exists, named, and tied to the measurement vocabulary', async ({ page }) => {
    await openPoints(page);
    const m = await model(page);

    const ids = m.points.map((p) => p.id);
    for (const required of REQUIRED) expect(ids).toContain(required);

    for (const point of m.points) {
      expect(point.displayName.length, `${point.id} must be named`).toBeGreaterThan(0);
      expect(point.origin).toBe('predefined');
      /*
       * THE BRIDGE TO THE EXISTING MEASUREMENT SYSTEM, asserted rather than
       * assumed. Every landmark except the axis marker names the `BodyRegion`
       * a measurement taken there would carry — which is what makes this a
       * foundation under the measurement engine instead of a second one.
       */
      if (point.region === 'axis') expect(point.measurementRegion).toBeNull();
      else expect(point.measurementRegion).not.toBeNull();
    }

    /* A landmark is NAMED ON SELECTION, not permanently — twenty-two labels at
       once would cover the body they describe. */
    await expect(page.getByTestId('body-point-name-left-elbow')).toBeHidden();
    await page.getByTestId('body-point-left-elbow').click();
    await expect(page.getByTestId('body-point-name-left-elbow')).toBeVisible();
    await expect(page.getByTestId('body-point-name-left-elbow')).toHaveText('Left elbow');
  });

  test('every paired landmark has its counterpart, and the pairing is mutual', async ({ page }) => {
    await openPoints(page);
    const m = await model(page);

    const sided = m.points.filter((p) => p.side !== 'centre');
    /* NON-VACUITY. `every` over an empty list is true, and a model that lost
       its pairs entirely would satisfy the loop below without it. */
    expect(sided.length).toBe(16);

    for (const point of sided) {
      expect(point.partner, `${point.id} must have a counterpart`).not.toBeNull();
      const partner = at(m, point.partner ?? '');
      expect(partner.symmetryGroup).toBe(point.symmetryGroup);
      expect(partner.side).toBe(point.side === 'left' ? 'right' : 'left');
      /* The relation is its own inverse, so a partner pointing somewhere else
         is caught here rather than producing a chain. */
      expect(partner.partner).toBe(point.id);
      /* Both halves of a pair sit at the same height, opened symmetric about
         the axis. A pair at two different heights is a body no symmetry code
         could rescue. */
      expect(partner.y).toBeCloseTo(point.y, 6);
      expect(partner.x - m.centreX).toBeCloseTo(m.centreX - point.x, 6);
    }

    /* The eight relationships the brief names, by group rather than by id. */
    const groups = new Set(sided.map((p) => p.symmetryGroup));
    expect([...groups].sort()).toEqual(
      ['ankle', 'elbow', 'hip', 'knee', 'shoulder', 'thigh', 'upper-arm', 'wrist'],
    );
  });

  test('the centre line is explicit, and is the axis the model measures against', async ({ page }) => {
    await openPoints(page);
    const m = await model(page);

    const axis = page.getByTestId('body-point-centre-line');
    await expect(axis).toBeAttached();
    /* The DRAWN axis and the MODEL's axis are one number, not two that agree.
       Two spellings of one fact is what this repo bans everywhere else. */
    expect(Number(await axis.getAttribute('data-centre-x'))).toBeCloseTo(m.centreX, 6);
    expect(at(m, 'body-centre').x).toBeCloseTo(m.centreX, 6);
    expect(m.centreX).toBeCloseTo(0.5, 6);
    expect(m.symmetric).toBe(true);

    /* A landmark ON the axis cannot be dragged off it — otherwise a body that
       calls itself symmetrical drifts crooked one waist at a time. */
    await dragTo(page, 'waist', { x: 0.26, y: 0.44 });
    const after = await model(page);
    const waist = at(after, 'waist');
    /* IT REACHED THE TARGET, not merely somewhere below where it started. A
       gesture clamped at the edge of the viewport lands short, and "it moved"
       cannot tell that apart from a drag that worked. */
    expect(waist.y).toBeCloseTo(0.44, 2);
    expect(waist.y).toBeGreaterThan(at(m, 'waist').y);
    /* And it stayed on the axis, though the drag aimed well to the left of it. */
    expect(waist.x).toBeCloseTo(after.centreX, 6);
  });

  test('coordinates are normalised, and do not change when the canvas does', async ({ page }) => {
    await openPoints(page);
    const before = await model(page);

    for (const point of before.points) {
      expect(point.x, `${point.id}.x`).toBeGreaterThanOrEqual(0);
      expect(point.x, `${point.id}.x`).toBeLessThanOrEqual(1);
      expect(point.y, `${point.id}.y`).toBeGreaterThanOrEqual(0);
      expect(point.y, `${point.id}.y`).toBeLessThanOrEqual(1);
    }

    const drawnBefore = await markerFraction(page, 'right-hip');
    /* 400, not 620: the frame is limited by the stage's HEIGHT until the
       window is narrow enough for width to bind. 620 used to be past that
       threshold because the 272px nav rail came out of the window first; below
       900px the shell now stacks and the rail sits above the content, so 620
       leaves the frame 620px and it stops changing size at all. The claim —
       a normalised coordinate is resolution-independent — is unchanged; only
       the width that means "narrow enough" moves. See globals.css.
       Below 640px the stacked nav also drops to icons only (d2c31a3), which
       leaves the content the full width, so 400 still decides. */
    await page.setViewportSize({ width: 400, height: 1120 });
    /* NON-VACUITY, and the version that survives sabotage: the frame must
       genuinely be a different SIZE, not merely in a different place. A test
       whose guard is satisfied by re-centring proves nothing about a
       resolution-independent coordinate. */
    await expect
      .poll(async () => (await markerFraction(page, 'right-hip')).frameW)
      .toBeLessThan(drawnBefore.frameW - 40);

    /* The landmark is still on the same part of the picture — which is the
       claim, and is not implied by the model number being unchanged. */
    const drawnAfter = await markerFraction(page, 'right-hip');
    expect(drawnAfter.x).toBeCloseTo(drawnBefore.x, 2);
    expect(drawnAfter.y).toBeCloseTo(drawnBefore.y, 2);

    const after = await model(page);
    for (const point of before.points) {
      expect(at(after, point.id).x, `${point.id}.x survived the resize`).toBeCloseTo(point.x, 6);
      expect(at(after, point.id).y, `${point.id}.y survived the resize`).toBeCloseTo(point.y, 6);
    }
  });

  test('dragging a landmark moves it, and moves its opposite the same way', async ({ page }) => {
    await openPoints(page);
    const before = await model(page);
    const leftBefore = at(before, 'left-shoulder');
    const rightBefore = at(before, 'right-shoulder');

    /* Outward, away from the centre line — the brief's own example. */
    await dragTo(page, 'left-shoulder', { x: 0.33, y: leftBefore.y });

    const after = await model(page);
    const left = at(after, 'left-shoulder');
    const right = at(after, 'right-shoulder');

    /* It moved, and by a real amount — the guard every assertion below needs. */
    expect(left.x).toBeLessThan(leftBefore.x - 0.01);
    expect(left.x).toBeCloseTo(0.33, 2);

    /* And the opposite moved the OTHER way by the SAME distance, which is what
       "equally around the centre line" means and is not implied by the mirror
       relation holding on a partner that never moved. */
    expect(right.x).toBeGreaterThan(rightBefore.x + 0.01);
    expect(right.x - rightBefore.x).toBeCloseTo(leftBefore.x - left.x, 5);
    expect(right.x).toBeCloseTo(2 * after.centreX - left.x, 5);
    expect(right.y).toBeCloseTo(left.y, 6);
    expect(after.symmetric).toBe(true);
  });

  test('symmetry survives every kind of edit, including the keyboard', async ({ page }) => {
    await openPoints(page);

    await dragTo(page, 'right-knee', { x: 0.62, y: 0.70 });
    await dragTo(page, 'left-wrist', { x: 0.28, y: 0.52 });

    const dragged = await model(page);
    /* Non-vacuity: a run in which nothing moved would satisfy `symmetric`. */
    expect(at(dragged, 'right-knee').x).toBeCloseTo(0.62, 2);
    expect(at(dragged, 'left-knee').x).toBeCloseTo(2 * dragged.centreX - 0.62, 2);
    expect(dragged.symmetric).toBe(true);

    const beforeKeys = at(dragged, 'left-elbow');
    const marker = page.getByTestId('body-point-left-elbow');
    await marker.focus();
    /* MORE THAN ONE PRESS. A single keystroke passes against a handler that
       loses its target after the first — the mistake this repo has already
       paid for on a text field, in a shape where every gesture would trip it. */
    await marker.press('ArrowLeft');
    await marker.press('ArrowLeft');
    await marker.press('ArrowUp');

    const nudged = await model(page);
    expect(at(nudged, 'left-elbow').x).toBeLessThan(beforeKeys.x - 0.005);
    expect(at(nudged, 'left-elbow').y).toBeLessThan(beforeKeys.y);
    expect(at(nudged, 'right-elbow').x).toBeCloseTo(2 * nudged.centreX - at(nudged, 'left-elbow').x, 5);
    expect(nudged.symmetric).toBe(true);
  });

  test('dragging the axis carries the whole body, and every offset with it', async ({ page }) => {
    await openPoints(page);
    const before = await model(page);

    /* The axis is a handle, not just a line. Moving it sideways is how a figure
       standing off-centre in a photograph gets its centre line put where the
       body actually is — and it must not change the body's SHAPE while doing
       it, which is the whole of this assertion. */
    await dragTo(page, 'body-centre', { x: 0.58, y: 0.5 });
    const after = await model(page);

    const dx = after.centreX - before.centreX;
    expect(dx).toBeGreaterThan(0.05); // the guard: it really moved
    expect(after.centreX).toBeCloseTo(0.58, 2);

    for (const point of before.points) {
      /* Every landmark travelled by the same amount, so every offset from the
         axis — and therefore every pair — is exactly as it was. */
      expect(at(after, point.id).x - point.x, `${point.id} travelled with the axis`)
        .toBeCloseTo(dx, 4);
      if (point.id !== 'body-centre') {
        expect(at(after, point.id).y, `${point.id} kept its height`).toBeCloseTo(point.y, 6);
      }
    }
    expect(after.symmetric).toBe(true);
  });

  test('the skeleton is represented in the model, and every drawn line is one of its relationships', async ({ page }) => {
    await openPoints(page);
    const m = await model(page);

    const linked = (from: string, to: string): boolean =>
      m.connections.some((c) => c.from === from && c.to === to);

    /* The two chains the brief names. Each is asserted link by link, so a
       missing middle joint fails here rather than being papered over by the
       endpoints existing. */
    for (const side of ['left', 'right']) {
      expect(linked(`${side}-shoulder`, `${side}-upper-arm`)).toBe(true);
      expect(linked(`${side}-upper-arm`, `${side}-elbow`)).toBe(true);
      expect(linked(`${side}-elbow`, `${side}-wrist`)).toBe(true);
      expect(linked('waist', `${side}-hip`)).toBe(true);
      expect(linked(`${side}-hip`, `${side}-thigh`)).toBe(true);
      expect(linked(`${side}-thigh`, `${side}-knee`)).toBe(true);
      expect(linked(`${side}-knee`, `${side}-ankle`)).toBe(true);
    }
    expect(linked('upper-bust', 'bust')).toBe(true);
    expect(linked('bust', 'under-bust')).toBe(true);
    expect(linked('under-bust', 'waist')).toBe(true);

    /* Every edge names two landmarks that actually exist — a relationship to
       nothing is the "arbitrary line" the brief refuses. */
    for (const c of m.connections) {
      expect(at(m, c.from).id).toBe(c.from);
      expect(at(m, c.to).id).toBe(c.to);
    }

    /*
     * AND THE DRAWING CANNOT CONTAIN A LINE THE MODEL DOES NOT HAVE.
     *
     * Counting is the honest form of the claim: it cannot be satisfied by a
     * renderer that draws the right lines plus a few decorative ones, which is
     * exactly what "do not draw arbitrary lines and call them relationships"
     * is asking about.
     */
    expect(m.connections.length).toBeGreaterThan(0);
    await expect(page.locator('.bodypt__bone')).toHaveCount(m.connections.length);
  });

  test('a landmark keeps its identity when its position changes', async ({ page }) => {
    await openPoints(page);
    const before = await model(page);
    const idsBefore = before.points.map((p) => p.id).sort();

    await page.getByTestId('body-point-right-thigh').click();
    await expect(page.getByTestId('body-point-right-thigh')).toHaveAttribute('aria-pressed', 'true');
    await dragTo(page, 'right-thigh', { x: 0.60, y: 0.64 });
    /* LANDS ON THE TARGET, not merely somewhere else. A marker remounted
       mid-gesture loses its pointer capture and stops following after the first
       step, which moves it a little — enough to satisfy "it changed" and
       nothing more. Verified by sabotage. */
    await expect(page.getByTestId('body-point-right-thigh'))
      .toHaveAttribute('data-point-x', /^0\.6/);
    /*
     * THE HANDLE SURVIVED ITS OWN POSITION CHANGING.
     *
     * Asserted HERE, and not after the next drag: picking up another landmark
     * moves the selection to it, which is correct behaviour and would make this
     * a test of the wrong thing. An element keyed on its own coordinate would
     * have remounted mid-gesture and dropped the selection — the "list keyed by
     * its own mutable content" defect, in the shape where every drag trips it.
     */
    await expect(page.getByTestId('body-point-right-thigh')).toHaveAttribute('aria-pressed', 'true');

    await dragTo(page, 'left-ankle', { x: 0.44, y: 0.88 });

    const after = await model(page);
    /* The guard: positions really did change, so the equality below is a claim
       about identity rather than about a page that did nothing. */
    expect(at(after, 'right-thigh').x).not.toBeCloseTo(at(before, 'right-thigh').x, 3);
    expect(at(after, 'left-ankle').y).not.toBeCloseTo(at(before, 'left-ankle').y, 3);

    /* Not one id changed, though two coordinates did. */
    expect(after.points.map((p) => p.id).sort()).toEqual(idsBefore);

    /*
     * ── AND FOCUS SURVIVES THE COORDINATE CHANGING ──
     *
     * The sharp end of the identity rule, and the only assertion here that
     * catches a React key built from the position. `locator.press()` re-focuses
     * the element every time, so it passes against a remount; the keyboard is
     * driven through the PAGE instead, which goes wherever focus actually is.
     * If the first press remounts the marker, focus falls to the body and the
     * second press moves nothing.
     *
     * This is the palette-row defect in the shape where every gesture trips it:
     * a row keyed on the word being typed lost focus after one character.
     */
    const elbow = page.getByTestId('body-point-left-elbow');
    await elbow.focus();
    const start = at(await model(page), 'left-elbow').x;
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    const moved = start - at(await model(page), 'left-elbow').x;
    /* Three presses, three nudges — not one and then silence. */
    expect(moved).toBeCloseTo(0.015, 5);
    await expect(elbow).toBeFocused();
  });

  test('the landmark layer leaves the existing actor surfaces alone', async ({ page }) => {
    await openPoints(page);
    await dragTo(page, 'left-hip', { x: 0.34, y: 0.50 });

    /* Phase 1 adds a surface; it must not have taken one away. Each of the
       three that existed before still opens, and the projection still draws. */
    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('actor-mode-photo')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('actor-empty')).toBeVisible();

    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('body-simulation-panel')).toBeVisible();

    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();

    /* And coming back finds the landmarks where they were left — the state
       outlives the tab, which is the reason it does not live in the canvas. */
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await model(page)).points.length).toBeGreaterThan(0);
    expect(at(await model(page), 'left-hip').x).toBeCloseTo(0.34, 2);
  });

  test('the surface says where the landmarks stand', async ({ page }) => {
    await openPoints(page);
    /* This used to assert that nothing persisted a landmark, which was true
       and is no longer. A body nobody has touched is at standard, and the bar
       says that rather than warning about a loss that cannot happen now. */
    await expect(page.getByTestId('body-point-save'))
      .toContainText('Every landmark is at its standard position');
    /* And which left it means, because on a front-on reference the picture's
       left is the subject's right and both conventions are in use. */
    await expect(page.getByTestId('body-point-handedness')).toContainText("subject's own right");
  });

  /**
   * ══ THE LANDMARKS ARE STILL THERE TOMORROW — 0067 ══
   *
   * Placing a neck, a bust and two hips on a photograph is the work the rest
   * of this screen is derived FROM, and it was the last of the Body Designer's
   * three authoring tools that a reload threw away.
   *
   * ── ABSENCE IS THE STANDARD POSITION, AND THAT IS WHAT MAKES RESET WORK ──
   *
   * A landmark nobody moved has no row. So these tests assert two different
   * things that look alike: that a moved landmark comes back where it was put,
   * and that a reset one comes back where the MODEL puts it — which is not the
   * same as coming back where it was last stored.
   */
  test('a moved landmark is still moved after leaving the page', async ({ page }) => {
    await openPoints(page);
    const url = page.url();
    await dragTo(page, 'left-hip', { x: 0.3, y: 0.56 });
    const moved = at(await model(page), 'left-hip');
    expect(Math.abs(moved.x - 0.34), 'the drag did not move anything').toBeGreaterThan(0.01);
    /* Its partner follows by construction, so it is stored too. */
    const partner = at(await model(page), 'right-hip');

    await expect(page.getByTestId('body-point-save'))
      .toContainText('stored with this specification', { timeout: 20_000 });

    /* LEAVE ENTIRELY, then come back. */
    await page.goto('/characters');
    await page.goto(url);
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await model(page)).points.length).toBeGreaterThan(0);

    const back = at(await model(page), 'left-hip');
    expect(back.x, 'the landmark did not survive leaving the page').toBeCloseTo(moved.x, 5);
    expect(back.y).toBeCloseTo(moved.y, 5);
    expect(at(await model(page), 'right-hip').x, 'the mirrored partner was not stored')
      .toBeCloseTo(partner.x, 5);
  });

  /**
   * ══ RESET MEANS THE MODEL'S POSITION, NOT THE LAST STORED ONE ══
   *
   * Two landmarks moved, one put back. After a full reload the reset one must
   * be where the model puts it and the other must still be where the designer
   * put it — which is the whole point of storing only what moved.
   */
  test('a reset landmark comes back at standard while the others stay put', async ({ page }) => {
    await openPoints(page);
    const url = page.url();

    await dragTo(page, 'left-hip', { x: 0.3, y: 0.56 });
    const hip = at(await model(page), 'left-hip');
    await dragTo(page, 'neck', { x: 0.5, y: 0.12 });
    const neck = at(await model(page), 'neck');
    await expect(page.getByTestId('body-point-save'))
      .toContainText('stored with this specification', { timeout: 20_000 });

    /* Reset EVERY landmark, then move one of them again. What must not happen
       is the reset being stored as a placement at the default. */
    await page.getByTestId('body-point-reset').click();
    await expect(page.getByTestId('body-point-save'))
      .toContainText('Every landmark is at its standard position', { timeout: 20_000 });
    const standardNeck = at(await model(page), 'neck');
    expect(standardNeck.y, 'reset did not return the neck to standard')
      .not.toBeCloseTo(neck.y, 3);

    await dragTo(page, 'left-hip', { x: hip.x, y: hip.y });
    await expect(page.getByTestId('body-point-save'))
      .toContainText('stored with this specification', { timeout: 20_000 });

    await page.reload();
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await model(page)).points.length).toBeGreaterThan(0);

    const after = await model(page);
    expect(at(after, 'neck').y, 'the reset landmark came back where it had been moved to')
      .toBeCloseTo(standardNeck.y, 5);
    expect(at(after, 'left-hip').x, 'the landmark that was moved again did not survive')
      .toBeCloseTo(hip.x, 3);
  });

  /**
   * Two specifications are two bodies.
   *
   * HONESTLY: this one passes against the session-only implementation too —
   * nothing persisting satisfies it just as well as persisting correctly does.
   * It is kept for what it will catch later, not offered as evidence now. The
   * three tests around it do fail without persistence.
   */
  test('landmarks moved on one specification do not reach another', async ({ page }) => {
    await openPoints(page);
    await dragTo(page, 'left-hip', { x: 0.3, y: 0.56 });
    const moved = at(await model(page), 'left-hip');
    await expect(page.getByTestId('body-point-save'))
      .toContainText('stored with this specification', { timeout: 20_000 });

    await openPoints(page);
    const fresh = at(await model(page), 'left-hip');
    expect(fresh.x, 'a new specification arrived with another body\'s landmarks')
      .not.toBeCloseTo(moved.x, 3);
    await expect(page.getByTestId('body-point-save'))
      .toContainText('Every landmark is at its standard position');
  });

  /**
   * DRAGGING THE AXIS MOVES ALL TWENTY-TWO, and every one of them has to be
   * written. A save that recorded only the handle the pointer was on would
   * store the axis and lose the twenty-one landmarks it carried.
   */
  test('moving the axis stores every landmark it carried', async ({ page }) => {
    await openPoints(page);
    const url = page.url();
    const before = await model(page);
    await dragTo(page, 'body-centre', { x: 0.58, y: at(before, 'body-centre').y });
    const shifted = await model(page);
    expect(at(shifted, 'body-centre').x, 'the axis did not move').toBeGreaterThan(0.52);
    await expect(page.getByTestId('body-point-save'))
      .toContainText('stored with this specification', { timeout: 20_000 });

    await page.goto('/characters');
    await page.goto(url);
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await model(page)).points.length).toBeGreaterThan(0);

    const after = await model(page);
    for (const id of ['body-centre', 'left-hip', 'right-hip', 'neck', 'left-wrist']) {
      expect(at(after, id).x, `${id} did not travel with the axis`)
        .toBeCloseTo(at(shifted, id).x, 5);
    }
  });
});
