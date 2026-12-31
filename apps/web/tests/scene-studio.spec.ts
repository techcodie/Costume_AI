/**
 * Scene Studio, end to end, against the real stack.
 *
 * Every assertion here goes through a real browser, a real Next server, the
 * real API, a real MinIO and a real Postgres. Nothing is intercepted and no
 * response is stubbed: the point of these tests is that they fail when the
 * parser, the API or the schema changes shape, and a mocked response would make
 * them pass through exactly that change.
 *
 * The scene count is asserted against the CORPUS EXPECTATION — the hand-written
 * statement of what a fixture means — rather than against whatever the screen
 * happened to render.
 */
import postgres from 'postgres';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, type Page } from '@playwright/test';

import {
  expectBreakdown, expectation, fixturePath, seedOrg, seedWarnedScript, useSession,
  type Seeded, OWNER_URL,
} from './fixtures';
// Pure function, imported for the DEMO_MODE truth table below. It takes its
// environment as an argument, so no server is involved.
import { demoModeRetired, devLoginMisconfigured } from '../lib/dev-login';
import { DevBannerView } from '../components/DevBannerLive';

/**
 * The real flow: pick a file, and everything else follows from the app.
 *
 * WAITS FOR HYDRATION FIRST, AND THAT IS THE WHOLE POINT OF THE HELPER.
 *
 * The file input is server-rendered, so Playwright can select it and set a file
 * on it the instant `goto` resolves. Setting a file dispatches a `change`
 * event — and before React hydrates there is no `onChange` attached, so the
 * event fires into nothing. The page sits in EMPTY forever and `scene-count`
 * NEVER APPEARS. Not late: never.
 *
 * That signature is what made it hard. "Never appears" reads like a slow parse,
 * which invites a longer timeout, which cannot possibly help. It cost THREE
 * sightings — one local, two in one CI run — and three re-runs that each
 * concluded "did not reproduce".
 *
 * A FOURTH sighting, in @costume/api under concurrent turbo, was tracked with
 * these and is NOT explained by this fix: that suite has no browser and no
 * hydration. It remains open. See docs/parser-design.md §3 — a fix that
 * absorbs an unrelated symptom is how a bug goes quiet instead of getting
 * fixed.
 *
 * Every upload in this file goes through here. A raw `setInputFiles` is a
 * race, and a test asserting it is guarded elsewhere in the file is a test
 * that can go stale.
 */
async function upload(page: Page, fixture: string): Promise<void> {
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
}

test.describe('a PDF becomes a breakdown', () => {
  let org: Seeded;

  test.beforeEach(async ({ context }) => {
    org = await seedOrg('alpha');
    await useSession(context, org);
  });

  test('scene count matches the corpus expectation', async ({ page }) => {
    const expected = await expectation('pdf-standard');
    await page.goto('/scene?view=script');

    // EMPTY comes first. The prototype had no such state at all.
    await expect(page.getByTestId('empty')).toBeVisible();

    await upload(page, 'pdf-standard.pdf');

    await expectBreakdown(page);
    await expect(page.getByTestId('scene-count'))
      .toHaveText(`${expected.scenes.length} scenes`);

    const cards = page.getByTestId('scene-card');
    await expect(cards.first()).toBeVisible();
    await expect(page.getByTestId('scene-slug').first())
      .toHaveText(expected.scenes[0]!.slug);
  });

  test('eighths render in n/8 form and NEVER without their source', async ({ page }) => {
    // An estimate presented as a measurement is a day of shooting nobody
    // costed, so the source travels with the number or the number is wrong.
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    const eighths = page.getByTestId('scene-eighths').first();
    await expect(eighths).toBeVisible();
    await expect(eighths).toHaveText(/^\d+( \d\/8)?meas\.$|^\d\/8meas\.$|^\d+( \d\/8)?est\.$|^\d\/8est\.$/);

    const source = page.getByTestId('eighths-source').first();
    await expect(source).toBeVisible();
    await expect(source).toHaveText(/^(meas\.|est\.)$/);

    // Every visible card carries one. Not just the first.
    const cards = await page.getByTestId('scene-card').all();
    for (const card of cards) {
      if ((await card.getAttribute('data-omitted')) === 'true') continue;
      const length = card.getByTestId('scene-eighths');
      if ((await length.count()) > 0) {
        await expect(card.getByTestId('eighths-source')).toHaveCount(1);
      }
    }
  });

  test('page range renders, preferring the printed number', async ({ page }) => {
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    const pages = page.getByTestId('scene-pages').first();
    await expect(pages).toBeVisible();
    // "3" or "3–6". Physical and printed are two spaces that disagree
    // routinely; either is valid, an empty one is not.
    await expect(pages).toHaveText(/^[0-9A-Za-z]+(–[0-9A-Za-z]+)?$/);
  });

  /**
   * THE CARD CARRIES NO MODEL OUTPUT AT ALL, and that is the assertion.
   *
   * This used to check that the mood slot was present and empty. The flow
   * changed underneath it: parse -> the user reviews and edits the scene list
   * -> THEN the model runs. At this point in the flow the LLM has not run and
   * cannot have run, so a mood slot could only ever say "not analysed" — a
   * permanently empty field teaches a reader to ignore it, and a field that
   * looks like it is waiting for data implies data is coming.
   *
   * Asserting its ABSENCE is what stops it drifting back in from the mock,
   * which shows mood on these cards because it depicts a later state of the
   * same screen.
   */
  test('cards carry PARSER data only — no mood, no setting', async ({ page }) => {
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    await expect(page.getByTestId('scene-mood')).toHaveCount(0);

    // And the parser's own facts are all still there.
    const card = page.getByTestId('scene-card').first();
    await expect(card.getByTestId('scene-number')).toBeVisible();
    await expect(card.getByTestId('scene-slug')).toBeVisible();
    await expect(card.getByTestId('scene-pages')).toBeVisible();
    await expect(card.getByTestId('scene-cast')).toBeVisible();
  });

  test('merge mode: adjacent scenes can be selected, non-adjacent say why not', async ({ page }) => {
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    const before = await page.getByTestId('scene-count').textContent();

    // Normal mode: no checkboxes anywhere.
    await expect(page.getByTestId('merge-check')).toHaveCount(0);

    await page.getByTestId('merge-start').click();
    await expect(page.getByTestId('merge-hint')).toContainText('Select two or more');
    await expect(page.getByTestId('merge-confirm')).toBeDisabled();

    const cards = page.getByTestId('scene-card');
    await cards.nth(0).getByRole('checkbox').check();
    await expect(page.getByTestId('merge-hint')).toContainText('1 selected');

    // The neighbour is available; a scene three along is not, and says so
    // rather than silently refusing the tick.
    await expect(cards.nth(1)).toHaveAttribute('data-blocked', 'false');
    await expect(cards.nth(3)).toHaveAttribute('data-blocked', 'true');
    await expect(cards.nth(3).getByTestId('merge-blocked')).toContainText('not adjacent');

    // Cancel leaves everything exactly as it was — nothing is written until
    // Confirm.
    await page.getByTestId('merge-cancel').click();
    await expect(page.getByTestId('merge-check')).toHaveCount(0);
    await expect(page.getByTestId('scene-count')).toHaveText(before ?? '');
  });

  test('the strip virtualises — it does not mount every card', async ({ page }) => {
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    const strip = page.getByTestId('scene-strip');
    const total = Number(await strip.getAttribute('data-total'));
    const rendered = Number(await strip.getAttribute('data-rendered'));
    expect(total).toBeGreaterThan(0);
    expect(rendered).toBeLessThanOrEqual(total);
  });
});

test.describe('the four states', () => {
  test('SCANNED PDF renders the refusal, and the .fdx ask is the action', async ({ page, context }) => {
    // The most-read message this product will ever produce.
    const org = await seedOrg('scanned');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-no-tounicode.pdf');

    const panel = page.getByTestId('parse-error');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toHaveAttribute('data-code', 'SCANNED_PDF_NO_TEXT_LAYER');

    // The remedy is the ACTION, not body text buried three paragraphs down.
    await expect(page.getByTestId('error-primary'))
      .toHaveText(/Send the Final Draft \(\.fdx\) file instead/);
    await expect(page.getByTestId('error-headline'))
      .toHaveText(/picture of a script/i);
    await expect(panel).toContainText(/refuse to guess|will not/i);

    // And no contact sheet: a scanned PDF produced no scenes, so there is
    // nothing to show and nothing that could look like a result.
    await expect(page.getByTestId('scene-strip')).toHaveCount(0);
  });

  test('the two 428s read DIFFERENTLY', async ({ page, context }) => {
    // "We need a password" and "that password was wrong" are different
    // sentences. Collapsing them makes a user retype the same password.
    const org = await seedOrg('locked');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-encrypted.pdf');

    const panel = page.getByTestId('parse-error');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toHaveAttribute('data-code', 'PDF_PASSWORD_REQUIRED');
    const firstHeadline = await page.getByTestId('error-headline').textContent();
    expect(firstHeadline).toMatch(/locked/i);

    // Same file, wrong password, SAME idempotency key — a retry of one action.
    await page.getByTestId('pdf-password').fill('definitely-not-it');
    await page.getByRole('button', { name: 'Unlock and parse' }).click();

    await expect(panel).toHaveAttribute('data-code', 'PDF_PASSWORD_INCORRECT', { timeout: 60_000 });
    const secondHeadline = await page.getByTestId('error-headline').textContent();
    expect(secondHeadline).toMatch(/did not open/i);
    expect(secondHeadline).not.toBe(firstHeadline);
    // The distinction a user actually needs.
    await expect(panel).toContainText(/owner password/i);
  });

  test('LOADING is a short whole-screen state, not per-card streaming', async ({ page, context }) => {
    const org = await seedOrg('loading');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    // Parsing is synchronous and about a second, so this may already be gone.
    // What must be true is that it never coexists with a rendered contact
    // sheet — that would be the streaming shape the queue has not been built.
    const loading = page.getByTestId('loading');
    if (await loading.isVisible().catch(() => false)) {
      await expect(page.getByTestId('scene-strip')).toHaveCount(0);
    }
    await expectBreakdown(page);
  });

  test('the profile strip shows the detected format and its confidence', async ({ page, context }) => {
    const org = await seedOrg('profile');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    await expect(page.getByTestId('profile-strip')).toBeVisible();
    /*
     * FOLDED WHEN NOTHING IS WRONG (web/easy-to-use): a confident parse with
     * no warning and no close call reads as one plain line with Details. The
     * confidence and the override are one click in — opened here the way a
     * person would. A warned or close parse never folds; the 0.61 test below
     * reads its confidence with no click, which is that guarantee asserted.
     */
    if (await page.getByTestId('profile-strip').getAttribute('data-folded') === 'true') {
      await page.getByTestId('profile-details').click();
    }
    await expect(page.getByTestId('profile-confidence')).toHaveText(/confidence \d\.\d\d/);
    // The override control. Every correction is a labelled example.
    await expect(page.getByTestId('format-override')).toBeVisible();
  });
});

test.describe('warnings reach the screen', () => {
  test('a low-confidence parse does NOT look like a confident one', async ({ page, context }) => {
    // The whole reason scripts.warnings exists.
    //
    // Seeded rather than parsed: no corpus PDF emits a warn-severity warning —
    // they are all well-formed enough that margin confidence holds — and the
    // documents that DO are short, heavily furnished, under NDA, and cannot be
    // committed. This is a database fixture read through the real API by the
    // real page; nothing is intercepted.
    const org = await seedOrg('warn');
    await seedWarnedScript(org);
    await useSession(context, org);
    await page.goto('/scene?view=script');

    const strip = page.getByTestId('warning-strip');
    await expect(strip).toBeVisible();
    // One line first; the warning itself one click away (the next test asserts the fold).
    await page.getByTestId('warning-toggle').click();
    await expect(page.getByTestId('warning-list')).toBeVisible();

    // Plain English, never the code. A costume director is not debugging a parser.
    await expect(strip).not.toContainText('low_margin_confidence');
    await expect(strip).toContainText(/less sure about where some scenes begin/i);
    await expect(strip).toContainText(/breakdown below is real/i);
    await expect(strip).toContainText(/check the boundaries/i);

    // It sits between the contact-sheet bar and the cards, and the breakdown is
    // still shown — a weaker parse is still a parse.
    await expectBreakdown(page);
    await expect(page.getByTestId('scene-card').first()).toBeVisible();

    // And the low confidence is visible in the profile strip too.
    await expect(page.getByTestId('profile-confidence')).toHaveText('confidence 0.61');
    // 2 vs 2 candidates is as close as a call gets.
    await expect(page.getByTestId('profile-close-call')).toBeVisible();
  });

  test('a superimposed date is on-screen text, not a member of the cast', async ({ page, context }) => {
    // The end of the chain the parser fix started: a phantom character is only
    // a defect once it reaches a person, and this is where it would.
    //
    // This describe block seeds per test rather than in a beforeEach, so the
    // session is set here. Without it the page correctly renders "authentication
    // is not built" and there is no file input at all.
    const org = await seedOrg('supers');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'text-supers-at-cue-margin.txt');
    await expect(page.getByTestId('scene-card').first()).toBeVisible();

    // Scene 2 carries the name plate, the shopfront sign and the silent cue.
    await page.getByTestId('scene-card').nth(1).click();
    const panel = page.getByTestId('scene-panel');
    await expect(panel).toBeVisible();

    const cast = panel.getByTestId('panel-cast');
    await expect(cast).toContainText('VESNA');
    await expect(cast).toContainText('DRIVER');
    // Silent, and still in the scene: a wryly is speech enough to be a person.
    await expect(cast).toContainText('OLD WOMAN');
    // The name plate and the shopfront are NOT people.
    await expect(cast).not.toContainText('DRAGUTIN');
    await expect(cast).not.toContainText('MILOSAVLJEVIC');
    await expect(cast).not.toContainText('Gold Bought and Sold');
    await expect(cast).toHaveText(/on camera/);

    // They are still IN the script text — a super is content, not furniture.
    const script = panel.getByTestId('panel-script');
    await expect(script.locator('[data-element="super"]').first()).toBeVisible();
    await expect(script.locator('[data-element="super"]')).toHaveCount(4);
    await expect(script).toContainText('DRAGUTIN');
  });

  test('ten warnings of one code render as ONE entry showing ten', async ({ page, context }) => {
    // The defect this replaces: one paragraph per occurrence. Ten scenes headed
    // LATER printed the same sentence ten times, pushed the contact sheet off
    // screen, and told the reader LESS than one line would have — "some scenes"
    // ten times, with the actual number left to be counted by hand.
    const org = await seedOrg('grouped');
    const SCENES = [
      'INT. WAR ROOM - LATER', 'EXT. QUAY - LATER', 'INT. TRAM - LATER',
      'INT. LIGHTHOUSE - LATER', 'EXT. HARBOUR - LATER', 'INT. TRAM - LATER',
      'EXT. ROOFTOP - LATER', 'INT. KITCHEN - LATER', 'EXT. BRIDGE - LATER',
      'INT. CELLAR - LATER',
    ];
    await seedWarnedScript(
      org,
      SCENES.map((slug, i) => ({
        code: 'unresolved_relative_time',
        severity: 'warn',
        message: `Scene "${slug}" is marked LATER, which can cross a time boundary and cannot be resolved deterministically.`,
        page: i + 1,
      })),
    );
    await useSession(context, org);
    await page.goto('/scene?view=script');

    const strip = page.getByTestId('warning-strip');
    await expect(strip).toBeVisible();
    await page.getByTestId('warning-toggle').click();
    await expect(page.getByTestId('warning-list')).toBeVisible();

    // ONE entry for the code, not ten.
    const group = strip.locator('[data-warning-code="unresolved_relative_time"]');
    await expect(group).toHaveCount(1);

    // The count is shown, and it is in the sentence rather than only in a badge.
    await expect(page.getByTestId('warning-count-unresolved_relative_time')).toHaveText('10');
    await expect(group).toContainText('10 scenes are headed LATER with no time of day');

    // The sentence appears ONCE. This is the actual regression guard: an entry
    // that renders the copy per occurrence would still satisfy every assertion
    // above while looking exactly like the bug.
    const body = (await group.innerText()).toLowerCase();
    expect(body.split('headed later with no time of day').length - 1).toBe(1);

    // The detail is one disclosure away, not thrown away, and it names scenes.
    await page.getByTestId('warning-expand-unresolved_relative_time').click();
    for (const slug of SCENES) await expect(group).toContainText(slug);

    // The unrelated code keeps its own entry — grouping is by code, not a merge.
    await expect(strip.locator('[data-warning-code="low_margin_confidence"]')).toHaveCount(1);
    // ...and a code with ONE occurrence gets no count badge and no disclosure.
    await expect(page.getByTestId('warning-count-low_margin_confidence')).toHaveCount(0);
    await expect(page.getByTestId('warning-expand-low_margin_confidence')).toHaveCount(0);
  });

  test('the warnings open on ONE line with their count, and every one is a click away', async ({ page, context }) => {
    // The block used to open with every warning's paragraph in the warning ink, above the work. It is now one line —
    // how many things to check — with the warning mark and edge kept, and a real button that opens the rest.
    const org = await seedOrg('warn-summary');
    const LATER = ['INT. WAR ROOM - LATER', 'EXT. QUAY - LATER', 'INT. TRAM - LATER'];
    await seedWarnedScript(org, LATER.map((slug, i) => ({
      code: 'unresolved_relative_time', severity: 'warn', message: `Scene "${slug}" is marked LATER.`, page: i + 1,
    })));
    await useSession(context, org);
    await page.goto('/scene?view=script');

    const strip = page.getByTestId('warning-strip');
    await expect(strip).toBeVisible();
    // Two codes were seeded (low margin confidence, and three LATERs): the line counts them, by code.
    await expect(page.getByTestId('warning-things')).toHaveText('2');
    await expect(page.getByTestId('warning-summary')).toBeVisible();
    // Folded: the list is in the page, hidden, and the button says so to a screen reader.
    const toggle = page.getByTestId('warning-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const list = page.getByTestId('warning-list');
    await expect(list).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-controls', (await list.getAttribute('id')) ?? 'no list id');
    // Every warning is still there, by code, none dropped by the fold.
    await expect(strip.locator('[data-warning-code]')).toHaveCount(2);

    // The fold is short: one line of a page, not a block of paragraphs. 120px holds the line and the button even
    // where they wrap onto two rows on a phone; the open strip is several times that.
    const folded = await strip.boundingBox();
    expect(folded?.height ?? 999).toBeLessThan(120);

    // Opened by keyboard as by pointer: a real button.
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(list).toBeVisible();
    await expect(page.getByTestId('warning-count-unresolved_relative_time')).toHaveText('3');
    await expect(strip.locator('[data-warning-code="low_margin_confidence"]')).toBeVisible();
    // And closed again.
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(list).toBeHidden();
  });

  test('an INFO-severity note does not raise a warning banner', async ({ page, context }) => {
    // pdf-watermarked emits watermark_detected at severity `info`. "This script
    // is watermarked" and "we were less sure about the boundaries" are
    // different claims, and giving them the same treatment would make the
    // warning strip mean nothing.
    const org = await seedOrg('info');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-watermarked.pdf');
    await expectBreakdown(page);
    await expect(page.getByTestId('warning-strip')).toHaveCount(0);
  });
});

test.describe('OMITTED', () => {
  test('renders its own state — the number is load-bearing', async ({ page, context }) => {
    // A locked number with no content. It must appear, because the schedule and
    // the call sheets reference it, and a gap in the sequence reads as a parser
    // failure.
    const org = await seedOrg('omitted');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-shooting-script.pdf');
    await expectBreakdown(page);

    // THE STRIP IS VIRTUALISED, so the omitted card is not in the DOM until it
    // is scrolled into range. An earlier version of this test looked only at
    // the initial window, found nothing, and reported "assertion not run" —
    // which is the soft skip this codebase refuses. Scroll until it is found,
    // and fail if the whole strip goes by without one.
    const strip = page.getByTestId('scene-strip');
    const omitted = page.locator('[data-testid="scene-card"][data-omitted="true"]');
    const width = await strip.evaluate((el) => el.scrollWidth);
    for (let x = 0; x <= width; x += 400) {
      await strip.evaluate((el, left) => { el.scrollLeft = left; }, x);
      if (await omitted.count() > 0) break;
    }
    await expect(
      omitted.first(),
      'pdf-shooting-script has an OMITTED scene; none reached the screen',
    ).toBeVisible();

    await expect(omitted.first().getByTestId('omitted-mark')).toHaveText('OMITTED');
    // The number survives. That is the entire reason the card exists.
    await expect(omitted.first().getByTestId('scene-number')).not.toBeEmpty();
    // And it carries no length, no cast and no mood — there is nothing to show.
    await expect(omitted.first().getByTestId('scene-eighths')).toHaveCount(0);
    await expect(omitted.first().getByTestId('scene-cast')).toHaveCount(0);
    await expect(omitted.first().getByTestId('scene-mood')).toHaveCount(0);
  });
});

test.describe('navigation', () => {
  test('unbuilt sections are visible, disabled, and not links', async ({ page, context }) => {
    const org = await seedOrg('nav');
    await useSession(context, org);
    // The Menu bar's right four links show from 1600px and fold into More below it (Update 5, Prompt 17.5).
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto('/scene?view=script');

    // All of them visible. Hiding them would make the product look like a
    // one-trick parser; a dead link would cost trust in the part that works.
    // Sixteen, not fourteen: Characters (/characters) and Cast & Mood (/cast)
    // are kept as two separate items, and so are Budgeting and Costume
    // Workspace — see Sidebar.tsx's own header comment on why.
    //
    // SEVENTEEN since Breakdown Export (/breakdown/print) — the printable
    // master sheet. This count did exactly what the comment below says it is
    // for: adding the nav item turned this red, so the number was reviewed
    // rather than a link appearing in the sidebar unremarked.
    //
    // EIGHTEEN since Embroidery Studio (/embroidery). Same story, and worth
    // recording that the tripwire fired a second time and worked: the route
    // and the nav item landed together, so the review this number exists to
    // force was "does /embroidery render", and it does.
    //
    // NINETEEN since Content Types (/content), and TWENTY since Movie Merch
    // and Marketplace. The tripwire fired a fourth time and the review it
    // forced was the right one: those last two point NOWHERE on purpose.
    // techcodie asked for both as their own sidebar items; neither has a
    // route, a table or an order path, so both landed disabled with a SOON
    // tag and are asserted that way below.
    //
    // TWENTY-ONE since Design Requests (/design-requests), which arrived
    // with the moodboards branch in the same merge that made Movie Merch a
    // route (/merchandise). Merch moved from the dark pair below to built
    // rather than changing the count; Design Requests is the one new item.
    //
    // TWENTY since Content Studio LEFT the nav (web/easy-to-use). The first
    // time this number went DOWN, and the review it forced: design/README.md
    // records Content Studio as the one permanent refusal, so a disabled
    // item with SOON was promising a page that will never come. Its absence
    // is asserted below in place of its old disabled state.
    //
    // STILL TWENTY after the prototype parity regroup (web/prototype-parity),
    // and worth writing down because the number held while the rail changed
    // completely. Three items LEFT the sidebar for the design's Workspaces
    // bar: Movie Merch, Marketplace and Budget Calc (/budget). Three came in
    // as disabled items, because the teacher's review reversed their refusal
    // and each is built later on the same branch: Content Studio, Budgeting
    // (the cross-production overview) and Reports. 20 - 3 + 3 = 20.
    //
    // NINETEEN since the design's own sidebar for the costume designer
    // (preview25, by Update 2's Prompt 2b with Update 3's amendment). The rail
    // changed completely again, and the review this forced: STUDIO TOOLS (7)
    // left — Cast & Mood, the Costume Workspace, Summary and Revision History
    // became tabs or reports of the page they belong to, Embroidery Studio and
    // Design Requests moved to the Menu bar's Create, Breakdown Export is a
    // report — and MY SPACE (Designer House, Tailor Requests) and OPERATIONS
    // (Billing, Courier Partners, Inventory, Patterns) came in from the design.
    // 20 - 7 + 2 + 4 = 19. Tailor Requests is disabled until its route is real.
    //
    // TWENTY-SEVEN since preview36 (Update 4, Phase 1): the designer's groups
    // became My Space, Design Studio, Operations, Resources and Inspiration.
    // Dashboard left for Designer House's Production Home tab (-1); Movie
    // Merchandise (+1), the five Create screens (+5) and Articles & knowledge,
    // Clients and Vendors (+3) are sidebar items now, as well as Menu bar
    // entries where the design keeps both. 19 - 1 + 1 + 5 + 3 = 27.
    //
    // TWENTY-EIGHT since Phase 3 of Update 4: the Discussion room joins My
    // Space where preview36 draws it, after Sizes & Measurements. 27 + 1 = 28.
    //
    // TWENTY-NINE since Phase 7 of Update 4: the Image workspace joins
    // Resources, last, as preview36 adds it, with its page. 28 + 1 = 29.
    //
    // THIRTY in the same phase: Video transcription joins My Space, last, as
    // preview36 adds it, with its page. 29 + 1 = 30.
    //
    // THIRTY-ONE since Update 5, Prompt 13f: Size Universe joins My Space
    // right after Sizes & Measurements, as preview36 places it, with its page
    // (D21). The review this forced: /size-universe renders. 30 + 1 = 31.
    //
    // AND THIS COUNT STAYS A LITERAL, deliberately, where the icon test's
    // did not. That one used 18 as incidental non-vacuity and now reads
    // NAV_ITEM_COUNT, because a number nobody needs to review is a number two
    // contributors will edit differently. This one is a TRIPWIRE: its whole
    // job is to go red when the rail changes so somebody looks. Deriving it
    // would make it pass silently, which is the opposite of why it is here.
    //
    // FIFTY since the teacher's frame (30 November 2026, components/studio): his
    // side menu is six cards — My Space 13, Design Studio 9, Content Studio 5,
    // Operations 5, Components 10, Resources 7 — and Settings at its foot.
    // The review this forced: every one of the 49 opens a page or says Coming
    // soon (studio-frame.spec.ts asks each), and the 15 not built are marked so
    // (data-built="false", reachability.spec.ts). 49 + 1 = 50.
    //
    // FIFTY-THREE since his 4 December menu: My Space gains Plan a collection for
    // movie (built, /collection-plan); Design Studio gains Design Mapping and
    // Content Studio Video Analysis (both Coming soon, by name). The review this
    // forced: the new page renders and both unbuilt items say Coming soon
    // (studio-frame.spec.ts, content-studio-menu.spec.ts). 52 + 1 = 53.
    //
    // FIFTY-FIVE since sir's 7 December files: Design Studio gains Design Studio
    // library (his CMS's catalogue, /design-library) and Resources gains Website
    // fonts (/website-fonts); Size Universe moves from My Space to Resources,
    // which changes no count. The review this forced: both new pages render
    // (reachability.spec.ts lists them, s7-fonts.spec.ts uses the second).
    // 54 + 1 = 55. Video Analysis was built on 9 December 2026, which flips its
    // data-built and changes no count.
    //
    // FIFTY-SIX since sir's Fashion Law Library (16 December 2026): Resources
    // gains it (/fashion-law), the same library the Students workspace's Fashion
    // Laws now draws. The review this forced: the page renders and the Resources
    // menu reaches it (fashion-law-shell.spec.ts), and reachability.spec.ts lists
    // it. 55 + 1 = 56.
    //
    // FIFTY-NINE since sir's newer prototype (December 2026): My Space gains My Canvas
    // (/my-canvas) and Send emails (/directory/send), and Resources gains My Contacts
    // (/directory/contacts). The review this forced: all three render
    // (reachability.spec.ts, studio-frame.spec.ts). 56 + 3 = 59. SIXTY-ONE: Client Directory and Vendor Directory stand beside Clients and Vendors, 59 + 2 = 61.
    await expect(page.locator('[data-testid^="nav-"]')).toHaveCount(61);

    const scene = page.getByTestId('nav-scene');
    await expect(scene).toHaveAttribute('data-built', 'true');
    await expect(scene).toHaveAttribute('href', '/scene');

    // Enabled in the SAME commit that made the route real, never before. The
    // count above is what makes flipping one early fail here rather than
    // shipping a link to a 404.
    const reports = page.getByTestId('nav-report-library');
    await expect(reports).toHaveAttribute('data-built', 'true');
    await expect(reports).toHaveAttribute('href', '/reports');

    // Embroidery Studio is a tab of Design & styling now (navigation as preview36), not the rail or the Menu bar.
    await expect(page.getByTestId('nav-embroidery')).toHaveCount(0);
    await page.getByTestId('menu-des').click();
    await expect(page.getByTestId('designer-entry-styling')).toHaveAttribute('href', '/designer/styling');
    await expect(page.getByTestId('menu-entry-embroidery')).toHaveCount(0);
    await page.keyboard.press('Escape');

    /*
     * CONTENT STUDIO IS BUILT (prototype parity, Prompt 11): D1 reversed the
     * old refusal into a script library and reader, with no AI writing.
     */
    const contentStudio = page.getByTestId('nav-content-studio');
    await expect(contentStudio).toHaveAttribute('data-built', 'true');
    await expect(contentStudio).toHaveAttribute('href', '/content-studio');

    /*
     * MARKETPLACE AND MOVIE MERCH ARE MENU BAR LINKS, as preview25 draws them
     * ("Costume Marketplace", "Movie Merchandise"). Both are built and link to
     * their routes; they kept the test ids they had on the Workspaces bar.
     */
    // In the teacher's bar (30 November 2026) each is a menu whose "Open the page" is its route.
    await expect(page.getByTestId('nav-marketplace')).toHaveCount(0);
    await page.getByTestId('menu-mkt').click();
    const marketplace = page.getByTestId('workspace-marketplace');
    await expect(marketplace, 'workspace-marketplace should be visible').toBeVisible();
    await expect(marketplace).toHaveAttribute('href', '/marketplace');
    await page.keyboard.press('Escape');
    await page.getByTestId('menu-mer').click();
    const merchandise = page.getByTestId('workspace-merchandise');
    await expect(merchandise).toHaveAttribute('href', '/merchandise');
    await page.keyboard.press('Escape');

    // The invented counts are gone. A number beside a disabled item reads as
    // real data behind a locked door.
    await expect(page.getByTestId('nav-projects')).not.toContainText('12');
    await expect(page.getByTestId('nav-vendors')).not.toContainText('24');
  });

  /**
   * THE SIDEBAR STAYS PUT WHILE THE PAGE SCROLLS.
   *
   * It scrolled away with the content, which on a long page left no way to
   * navigate without scrolling back to the top.
   *
   * The fix needs TWO rules and only one is obvious: `position: sticky` plus
   * `align-self: flex-start`. `.shell` is a flex row, so its children stretch
   * to the full content height by default — an element already as tall as the
   * page has nowhere to stick to, and the sticky silently does nothing. This
   * asserts the OBSERVABLE behaviour rather than the CSS, so a future layout
   * change that breaks it fails here whatever the declarations say.
   */
  test('the sidebar does not scroll away with the page', async ({ page, context }) => {
    // A REAL BREAKDOWN, because an empty page is not tall enough to scroll and
    // the assertion would pass by doing nothing. The vacuity check below caught
    // exactly that on the first run.
    const org = await seedOrg('sticky-nav');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);
    await expect(page.getByTestId('nav-scene')).toBeVisible();

    const top = async (): Promise<number> => page.evaluate(() => {
      const nav = document.querySelector('[data-testid="sidebar"]');
      return nav === null ? Number.NaN : Math.round(nav.getBoundingClientRect().top);
    });

    const before = await top();
    await page.evaluate(() => {
      window.scrollTo(0, Math.max(document.body.scrollHeight - window.innerHeight, 400));
    });
    const scrolled = await page.evaluate(() => Math.round(window.scrollY));
    // The page must actually have scrolled, or this proves nothing.
    expect(scrolled, 'the page did not scroll — the assertion below is vacuous')
      .toBeGreaterThan(0);

    /*
     * A TOLERANCE, and not because the assertion is soft. Sub-pixel layout
     * makes the value -0.4 here, and `Math.round` turns that into `-0`, which
     * `Object.is(-0, 0)` reports as unequal — the first run failed on that and
     * not on the behaviour. One pixel is well inside "did not move" and well
     * outside "scrolled away with 400+ pixels of content".
     */
    expect(
      Math.abs(await top() - before),
      'the sidebar moved with the page',
    ).toBeLessThanOrEqual(1);
    /*
     * And every item is still reachable WITHOUT SCROLLING THE PAGE BACK UP —
     * which is the property this test is actually about. `.nav__groups` scrolls
     * internally (`overflow-y: auto`) once its own content outgrows the
     * viewport, which sixteen items now does; `scrollIntoViewIfNeeded` reaches
     * `nav-settings` the same way a person would, entirely inside that
     * internal scroll, with the outer page untouched.
     */
    // No group is folded; the last item is Settings, at the foot of
    // INSPIRATION (preview25's order).
    await page.getByTestId('nav-settings').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('nav-settings')).toBeInViewport();
    // The outer page did not move to get there.
    expect(
      Math.abs(await top() - before),
      'the sidebar moved with the page while reaching the last item',
    ).toBeLessThanOrEqual(1);
  });
});

/**
 * THE DEV BANNER WRAPS RATHER THAN FORCING THE PAGE WIDE — PHASE 24.
 *
 * `.dev-banner` is a `display: flex` row with no `flex-wrap`, rendered on
 * EVERY page the shim is live on. At 640px and below its three children
 * (the bold label, the explanation, "serving <sha> on <branch> · started
 * ...") could not fit on one line and would not wrap either, so the ROW's
 * own intrinsic width — not any one page's own content — set the floor
 * `document.documentElement.scrollWidth` could never go below. That is
 * what made it a UNIVERSAL overflow, identical to the pixel on five
 * unrelated pages at once (merchandise, moodboards, scene, costume,
 * characters), each previously reported as overflowing "below ~768px"
 * when the shared banner was in fact the dominant cause down to 640px.
 *
 * Fixed with `flex-wrap: wrap` on `.dev-banner` alone — the row now
 * breaks onto additional lines instead of refusing to shrink. Narrower
 * than 640px still overflows on most pages (the Sidebar's own fixed
 * width plus a page's own minimum content width — a different, smaller,
 * scattered issue, deliberately not addressed here; see the Phase 24
 * checkpoint).
 */
test.describe('the dev banner at narrow widths', () => {
  test('wraps instead of forcing the page wider than the viewport', async ({ page, context }) => {
    const org = await seedOrg('dev-banner-overflow');
    await useSession(context, org);
    /*
     * THE BANNER IS DRAWN HERE BY ITS OWN COMPONENT, BECAUSE THIS SERVER CANNOT DRAW IT.
     *
     * This suite runs a production build, where the shim is off, and the banner now renders only where the
     * server's `DEV_LOGIN_ENABLED` is true (components/DevBanner.tsx) — there is no request left to fake, which
     * was the point: the old in-browser probe 404'd on every production page. The bug pinned here is pure CSS
     * layout on `.dev-banner`, so the banner's real markup (DevBannerView, the component the shim's pages draw)
     * is rendered here and put where PageShell puts it, at the top of the page's <main>, under the app's own
     * stylesheet.
     */
    const banner = renderToStaticMarkup(createElement(DevBannerView, {
      server: { sha: 'testsha1', branch: 'web/moodboards', startedAt: new Date().toISOString() },
    }));
    await page.goto('/scene?view=script');
    await expect(page.locator('main#main')).toHaveCount(1);
    await page.locator('main#main').evaluate((main, html) => { main.insertAdjacentHTML('afterbegin', html); }, banner);
    await expect(page.getByTestId('dev-banner')).toBeVisible();

    for (const width of [768, 640]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }

    // The banner's own content is still all present and readable — wrapping
    // onto more lines is not the same as something being clipped or hidden.
    await expect(page.getByTestId('dev-banner')).toContainText('DEVELOPMENT LOGIN');
    await expect(page.getByTestId('dev-banner-server')).toBeVisible();
    await expect(page.getByTestId('dev-banner-sha')).toBeVisible();
  });
});

test.describe('without a session', () => {
  /**
   * ── THIS ASSERTION INVERTED, AND THE OLD ONE FAILING IS WHY ──
   *
   * It used to pin the words "authentication is not built", which were true and
   * were the point: rather than fake a login, the screen said there wasn't one.
   *
   * There is one now, so the sentence became false — and this test went red
   * against the new sign-in form, which is exactly what a copy assertion is
   * for. It is the inverse that matters now: the screen must OFFER the login
   * rather than describe its absence.
   *
   * `sign-in.spec.ts` drives the form; this only pins what a signed-out
   * visitor to Scene Studio is shown, because that page had its own inline
   * copy of the panel and the shared component did not reach it.
   */
  test('offers the real sign-in form rather than describing its absence', async ({ page }) => {
    await page.goto('/scene');
    await expect(page.getByTestId('no-session')).toBeVisible();
    // Update 5, Prompt 6: the form is /sign-in; the shared panel links there with this page as `next`.
    await expect(page.getByTestId('sign-in-link')).toHaveAttribute('href', '/sign-in?next=%2Fscene');
    // The sentence that stopped being true must not come back.
    await expect(page.getByTestId('no-session')).not.toContainText(/not built/i);
  });
});

test.describe('the development login shim cannot ship', () => {
  /**
   * This suite runs against `pnpm start` — a PRODUCTION build with
   * NODE_ENV=production — which is exactly the environment the shim must not
   * work in. That makes this a real check rather than a simulated one.
   */
  test('is absent from a production build', async ({ request }) => {
    const get = await request.get('/api/dev-login');
    expect(get.status(), 'the dev login route answered in a production build').toBe(404);

    const post = await request.post('/api/dev-login');
    expect(post.status()).toBe(404);

    // 404, not 403. "Forbidden" would confirm the route exists, and a route
    // that should not exist in production must not be discoverable from it.
    expect(await post.text()).not.toContain('forbidden');
  });

  test('and its banner never renders there', async ({ page }) => {
    // Every other guard is invisible in a screenshot. This is the one a person
    // would notice, so its ABSENCE in production is worth pinning too.
    await page.goto('/scene?view=script');
    await expect(page.getByTestId('dev-banner')).toHaveCount(0);
    await expect(page.getByTestId('dev-signin')).toHaveCount(0);
  });

  /**
   * ── DEMO_MODE IS RETIRED, AND SETTING IT IS A BOOT FAILURE ──
   *
   * This used to assert a truth table: DEMO_MODE=1 alongside DEV_LOGIN=1 was
   * the documented way to run the shim under NODE_ENV=production, and the
   * property pinned was that it took BOTH variables so nobody reached an open
   * login by setting one.
   *
   * That escape hatch existed for one reason, stated in its own comment: a
   * hosted demo has to sign in, and the shim was the only login there was.
   * There is a real one now — POST /v1/auth/login, one credential, argon2id —
   * so the premise is false and what remained was a documented passwordless
   * login in production.
   *
   * So the assertion inverts. DEV_LOGIN under production is a misconfiguration
   * full stop, with no second variable that widens it, and DEMO_MODE being SET
   * AT ALL is its own boot failure. Throwing rather than ignoring is the
   * point: a flag that silently stops working leaves a deployment that looks
   * configured for a demo and has no way in.
   */
  test('DEMO_MODE is retired — set at all, it refuses to boot', async () => {
    const prod = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;

    // THE ROW THAT CHANGED. This used to be `false`, and that was the hatch.
    expect(
      demoModeRetired({ ...prod, DEMO_MODE: '1' }),
      'a retired flag must fail loudly, not be ignored',
    ).toBe(true);
    expect(demoModeRetired({ ...prod, DEMO_MODE: '0' }), 'any value at all').toBe(true);
    expect(demoModeRetired(prod), 'absent is the only acceptable state').toBe(false);

    // DEV_LOGIN under production still refuses, and NOTHING widens it now.
    expect(
      devLoginMisconfigured({ ...prod, DEV_LOGIN: '1' }),
      'production + DEV_LOGIN must throw at boot',
    ).toBe(true);
    expect(
      devLoginMisconfigured({ ...prod, DEV_LOGIN: '1', DEMO_MODE: '1' }),
      'there is no longer a flag that makes the shim acceptable in production',
    ).toBe(true);

    // Outside production the shim is fine; DEMO_MODE is still retired there.
    const dev = { NODE_ENV: 'development', DEV_LOGIN: '1' } as NodeJS.ProcessEnv;
    expect(devLoginMisconfigured(dev)).toBe(false);
    expect(demoModeRetired({ ...dev, DEMO_MODE: '1' })).toBe(true);
  });
});

test.describe('the scene detail panel', () => {
  /**
   * A card is a summary. Until this panel existed there was nowhere in the
   * product to READ the scene — which for a costume director is the primary
   * thing, since the costume is inferred from the text.
   */
  test.beforeEach(async ({ context, page }) => {
    const org = await seedOrg('panel');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);
  });

  test('selecting a card opens the scene, with cue / dialogue / action distinguished', async ({ page }) => {
    // The first scene is selected as soon as a breakdown lands. The panel is the
    // primary content, and leaving it blank after a successful parse would be a
    // worse first impression than showing scene one.
    const panel = page.getByTestId('scene-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('panel-slug')).toHaveText('INT. WAR ROOM - NIGHT');

    // Selecting a DIFFERENT card moves the panel to it.
    const third = page.getByTestId('scene-card').nth(2);
    const thirdSlug = (await third.getByTestId('scene-slug').innerText()).trim();
    await third.click();
    await expect(panel.getByTestId('panel-slug')).toHaveText(thirdSlug);
    await expect(panel).toHaveAttribute('data-scene-id', await third.getAttribute('data-scene-id') ?? '');

    // Back to scene one, where the script text is asserted below.
    await page.getByTestId('scene-card').first().click();
    await expect(panel.getByTestId('panel-slug')).toHaveText('INT. WAR ROOM - NIGHT');

    // THE TEXT IS THE POINT. And its structure comes from the parser, not from
    // a component guessing at screenplay typography.
    const script = page.getByTestId('panel-script');
    await expect(script).toBeVisible();
    await expect(script.locator('[data-element="character"]').first()).toBeVisible();
    await expect(script.locator('[data-element="dialogue"]').first()).toBeVisible();
    await expect(script.locator('[data-element="action"]').first()).toBeVisible();

    // Three distinct treatments, not one wall of text.
    const cue = await script.locator('[data-element="character"]').first().evaluate(
      (el) => getComputedStyle(el).fontFamily);
    const dialogue = await script.locator('[data-element="dialogue"]').first().evaluate(
      (el) => getComputedStyle(el).fontFamily);
    expect(cue).not.toBe(dialogue);
  });

  test('a V.O.-only character is shown as heard, not seen', async ({ page, context }) => {
    // "5 detected" cannot say that two of them need nothing made. This is where
    // that becomes actionable rather than a dashed border.
    //
    // text-vo-os is the fixture built for exactly this distinction — no PDF in
    // the corpus carries a (V.O.), so using pdf-standard here asserted nothing.
    const org = await seedOrg('voiceonly');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'text-vo-os.txt');
    await expectBreakdown(page);

    const strip = page.getByTestId('scene-strip');
    const withVoice = page.locator('[data-testid="scene-card"]:has([data-testid="voice-only"])');
    const width = await strip.evaluate((el) => el.scrollWidth);
    for (let x = 0; x <= width; x += 400) {
      await strip.evaluate((el, left) => { el.scrollLeft = left; }, x);
      if ((await withVoice.count()) > 0) break;
    }
    await expect(withVoice.first(), 'text-vo-os has a (V.O.) character').toBeVisible();
    await withVoice.first().click();

    const voice = page.getByTestId('cast-voice').first();
    await expect(voice).toBeVisible();
    await expect(voice).toContainText('heard, not seen');
    await expect(page.getByTestId('panel-voice-note')).toContainText(/no costume is needed/i);
    // The extension, exactly as printed.
    await expect(voice.locator('.cast__ext')).toContainText(/V\.O\./);

      /*
     * ASSERTED, NOT CONDITIONAL. This was `if (count > 0) { ... }`, which is
     * the skip that reports success having checked nothing: a count read before
     * the panel's cast rows render returns 0, the block never runs, and the
     * test passes without ever looking at the thing it exists for.
     *
     * The fixture settles it — `text-vo-os.txt` parses to 11 scene-character
     * rows, 2 V.O., 1 O.S. and 7 physically present — so a zero here is a race,
     * never a legitimate absence. `toBeVisible` waits; the count cannot.
     *
     * WORDING CHANGED ON PURPOSE (December 2026). This asserted only that SOME
     * present row said "on camera", which every present row did — including an
     * (O.S.) speaker nobody sees. A present row now says how it is shown, read
     * from its own cues, so each one is checked by its framing attribute and its
     * words together. The off-screen case has its own test below.
     */
    const present = page.getByTestId('cast-present');
    await expect(present.first(), 'text-vo-os has present characters').toBeVisible();
    const onCamera = page.locator('[data-testid="cast-present"][data-framing="on-camera"]');
    await expect(onCamera.first(), 'the scene with a voice has somebody seen speaking').toBeVisible();
    const rows = await present.count();
    expect(rows).toBeGreaterThan(0);
    await expect(onCamera, 'every present row here is seen: no cue in this scene is (O.S.)').toHaveCount(rows);
    await expect(present.locator('.cast__state')).toHaveText(Array.from({ length: rows }, () => 'on camera'));
  });

  test('an (O.S.)-only character is heard off-screen: in the scene and dressed, never "on camera"', async ({ page, context }) => {
    // (O.S.) is out of frame, not absent: the parser counts the speaker as
    // present, so they need a costume. Every screen printed that as "on
    // camera", which told a reader a voice from down the corridor was in shot.
    // text-vo-os has exactly such a speaker, cued (O.S.) on every line of one
    // scene, beside a seen speaker and a filtered voice. Matched by cue and by
    // framing attribute, never by the scene's position or its heading.
    const org = await seedOrg('offscreen');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, 'text-vo-os.txt');
    await expectBreakdown(page);

    const card = page.locator('[data-testid="scene-card"]:has([data-cue="DUBROV"])');
    const strip = page.getByTestId('scene-strip');
    const width = await strip.evaluate((el) => el.scrollWidth);
    for (let x = 0; x <= width; x += 400) {
      await strip.evaluate((el, left) => { el.scrollLeft = left; }, x);
      if ((await card.count()) > 0) break;
    }
    await expect(card, 'DUBROV speaks in exactly one scene of text-vo-os').toHaveCount(1);
    // Present, so the card lists DUBROV with the people who need a costume, not with the voices.
    await expect(card.locator('[data-testid="voice-only"][data-cue="DUBROV"]')).toHaveCount(0);
    await card.click();

    // THE WORKSPACE (the default view): the chip says it, and so does its accessible name.
    const chip = page.locator('[data-testid="ws-who"][data-character="DUBROV"]');
    await expect(chip).toHaveAttribute('data-framing', 'off-screen');
    await expect(chip).toHaveAccessibleName('DUBROV · heard off-screen');
    await expect(page.locator('[data-testid="ws-who"][data-character="ALEXEI"]')).toHaveAttribute('data-framing', 'on-camera');
    await expect(page.locator('[data-testid="ws-who"][data-character="ALEXEI"]')).toHaveAccessibleName('ALEXEI');
    await expect(page.getByRole('group', { name: 'Characters in this scene, on camera or heard off-screen' })).toBeVisible();
    await expect(page.getByTestId('ws-tile-characters')).toContainText('In the scene, speaking');
    await page.locator('[data-testid="ws-tab"][data-tab="intel"]').click();
    await expect(page.getByTestId('ws-intel-cast')).toContainText('1 on camera · 1 heard off-screen · 1 voice only');

    // THE READING PANEL: the same fact, in the same words.
    await page.getByTestId('ws-open-script').click();
    const panel = page.getByTestId('scene-panel');
    const dubrov = panel.locator('[data-testid="cast-present"][data-cue="DUBROV"]');
    await expect(dubrov).toHaveAttribute('data-framing', 'off-screen');
    await expect(dubrov.locator('.cast__state')).toHaveText('heard off-screen');
    await expect(dubrov).not.toContainText('on camera');
    const alexei = panel.locator('[data-testid="cast-present"][data-cue="ALEXEI"]');
    await expect(alexei).toHaveAttribute('data-framing', 'on-camera');
    await expect(alexei.locator('.cast__state')).toHaveText('on camera');
    const viktoria = panel.locator('[data-testid="cast-voice"][data-cue="VIKTORIA"]');
    await expect(viktoria).toHaveAttribute('data-framing', 'voice');
    await expect(viktoria.locator('.cast__state')).toHaveText('heard, not seen');
    await expect(panel.getByTestId('panel-offscreen-note')).toContainText('One character is heard off-screen');
    await expect(panel.getByTestId('panel-offscreen-note')).toContainText('still need a costume');
  });

  test('both page spaces render, and disagreement is called normal', async ({ page }) => {
    await page.getByTestId('scene-card').first().click();
    const printed = page.getByTestId('panel-printed-page');
    const physical = page.getByTestId('panel-physical-page');
    await expect(printed).toBeVisible();
    await expect(physical).toBeVisible();

    const p = (await printed.innerText()).trim();
    const q = (await physical.innerText()).trim();
    if (p !== q && !p.startsWith('—')) {
      // They disagree routinely and must never be reconciled. Saying so is what
      // stops it reading as a bug.
      await expect(page.getByTestId('panel-pages-disagree')).toContainText(/normal/i);
    }
  });

  test('an intercut scene names where else it plays', async ({ page, context }) => {
    // Reporting a character at the heading's location when they are elsewhere
    // sends the AD a pairing that is simply false. VIKTORIA speaks in a scene
    // headed INT. WAR ROOM from a submarine; she needs a costume, and she is
    // not in the war room.
    //
    // text-intercut is the fixture built for this. An earlier version used
    // pdf-dual-dialogue, whose scenes are all `standard`, so it degraded to
    // "assertion not run" — which is the soft skip this codebase refuses.
    const org = await seedOrg('intercut');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'text-intercut.txt');
    await expectBreakdown(page);

    const intercut = page.locator('[data-testid="scene-card"]:has([data-testid="scene-kind"])');
    await expect(intercut.first(), 'text-intercut has intercut scenes').toBeVisible();
    await intercut.first().click();

    await expect(page.getByTestId('panel-kind')).toHaveText('INTERCUT');
    const named = page.getByTestId('panel-intercut');
    await expect(named).toBeVisible();
    // Spelled out as a scheduling fact, not abbreviated to a chip.
    await expect(named).toContainText(/This scene also plays at/i);
    await expect(named).toContainText(/SUBMARINE B-59|WAR ROOM/);
    await expect(named).toContainText(/not all at the heading/i);
  });

  test('a montage is marked as one scene with many beats', async ({ page, context }) => {
    // A montage is ONE scene. Its beats are not boundaries, and a breakdown
    // that split them would over-count the day.
    const org = await seedOrg('montage');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'text-montage.txt');
    await expectBreakdown(page);

    const kinded = page.locator('[data-testid="scene-card"]:has([data-testid="scene-kind"])');
    await expect(kinded.first()).toBeVisible();
    await kinded.first().click();
    await expect(page.getByTestId('panel-kind')).toHaveText('MONTAGE');
  });

  test('selection SURVIVES the strip virtualising', async ({ page }) => {
    // The exact failure: pick a scene, scroll far enough that its card is
    // unmounted, scroll back. The id lives in state and the scene is looked up
    // in the FULL list, so the panel must never blink out.
    const strip = page.getByTestId('scene-strip');
    const total = Number(await strip.getAttribute('data-total'));
    expect(total).toBeGreaterThan(8);

    // Select a card near the end.
    const width = await strip.evaluate((el) => el.scrollWidth);
    await strip.evaluate((el, w) => { el.scrollLeft = w; }, width);
    await page.waitForTimeout(300);
    const last = page.getByTestId('scene-card').last();
    /*
     * WAITED FOR, because 300ms is a guess about a virtualised list. An empty
     * read here does not fail: `chosenSlug` becomes '' and every later
     * `toHaveText('')` can be satisfied by a panel that rendered nothing, so
     * the whole test would pass while proving the opposite of its name.
     */
    const slugCell = last.getByTestId('scene-slug');
    await expect(slugCell).not.toBeEmpty();
    const chosenSlug = (await slugCell.innerText()).trim();
    await last.click();
    await expect(page.getByTestId('panel-slug')).toHaveText(chosenSlug);

    // Scroll back to the very start — the selected card is now unmounted.
    await strip.evaluate((el) => { el.scrollLeft = 0; });
    await page.waitForTimeout(400);
    const stillMounted = await page
      .locator(`[data-testid="scene-card"][data-scene-id="${await page.getByTestId('scene-panel').getAttribute('data-scene-id')}"]`)
      .count();
    expect(stillMounted, 'the card should be unmounted for this to prove anything').toBe(0);

    // The panel is unchanged.
    await expect(page.getByTestId('scene-panel')).toBeVisible();
    await expect(page.getByTestId('panel-slug')).toHaveText(chosenSlug);
  });

  test('left and right arrows move between scenes', async ({ page }) => {
    await page.getByTestId('scene-card').first().click();
    /*
     * WAIT BEFORE READING. Both of these were one-shot reads taken immediately
     * after an action that re-renders the panel, and they fail in OPPOSITE
     * directions — which is why neither is safe:
     *
     *   `second` read early equals `first`  -> red on correct behaviour
     *   `first`  read early is EMPTY        -> `second !== ''` passes, GREEN on
     *                                          a panel that never rendered
     *
     * The second is the one that matters: a test that cannot fail is worse than
     * one that fails noisily.
     */
    const slug = page.getByTestId('panel-slug');
    await expect(slug).not.toBeEmpty();
    const first = (await slug.innerText()).trim();

    await page.keyboard.press('ArrowRight');
    // The panel MOVED — waited for, not sampled and hoped.
    await expect(slug).not.toHaveText(first);
    const second = (await slug.innerText()).trim();
    expect(second).not.toBe(first);

    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('panel-slug')).toHaveText(first);
  });

  test('diagnostics are present but collapsed', async ({ page }) => {
    // What turns "scene 47 is wrong" into a fix, without being in the way.
    await page.getByTestId('scene-card').first().click();
    const details = page.getByTestId('panel-diagnostics');
    await expect(details).toBeVisible();
    await expect(details).not.toHaveAttribute('open', /.*/);
    await details.locator('summary').click();
    await expect(details.getByTestId('panel-rule')).toHaveText(/^[a-z]+\.[a-z]+\.v\d+$/);
  });

  test('an unnumbered script says so ONCE, not on every card', async ({ page }) => {
    // 84 repetitions of "no scene no." states a fact about the document 84
    // times while saying nothing about any scene.
    await expect(page.getByTestId('no-scene-numbers')).toBeVisible();
    await expect(page.getByTestId('no-scene-numbers')).toHaveText('this script has no scene numbers');
    const numbers = await page.getByTestId('scene-number').allInnerTexts();
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) expect(n).not.toMatch(/no scene no\./);
  });
});

test.describe('scenes are scoped to a SCRIPT, not a project', () => {
  /**
   * The bug this pins: a second upload showed 85 scenes — 84 from the first
   * script plus 1 from the second — while the header read "1 scenes" from the
   * script row. A project holds every draft ever uploaded, so "the project's
   * scenes" is not a question with a correct answer.
   */
  test('two scripts in one project each show only their own scenes', async ({ page, context }) => {
    const org = await seedOrg('drafts');
    await useSession(context, org);
    await page.goto('/scene?view=script');

    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);
    const first = await expectation('pdf-standard');
    await expect(page.getByTestId('scene-count')).toHaveText(`${first.scenes.length} scenes`);
    const firstName = await page.getByTestId('current-draft').innerText();

    // Draft two, into the SAME project.
    await upload(page, 'pdf-numbered.pdf');
    await expect(page.getByTestId('current-draft')).not.toHaveText(firstName, { timeout: 60_000 });
    const second = await expectation('pdf-numbered');
    await expect(page.getByTestId('scene-count')).toHaveText(`${second.scenes.length} scenes`);

    // And emphatically NOT the sum, which is what the bug produced.
    const total = Number(await page.getByTestId('scene-strip').getAttribute('data-total'));
    expect(total).toBe(second.scenes.length);
    expect(total).not.toBe(first.scenes.length + second.scenes.length);
  });

  test('the header count and the contact-sheet count ALWAYS agree', async ({ page, context }) => {
    // Read from different places — the script row and the loaded scenes — so
    // the equality is a real invariant, not a tautology. Their DISAGREEMENT is
    // what exposed the bug, which makes it worth asserting permanently.
    const org = await seedOrg('agree');
    await useSession(context, org);
    await page.goto('/scene?view=script');

    for (const fixture of ['pdf-standard.pdf', 'pdf-numbered.pdf', 'pdf-shooting-script.pdf']) {
      await upload(page, fixture);
      await expectBreakdown(page);
      await expect(page.getByTestId('current-draft')).toContainText(fixture, { timeout: 60_000 });

      const strip = await page.getByTestId('profile-strip').innerText();
      const header = Number(/(\d+) scenes/.exec(strip)?.[1]);
      const sheet = Number(/(\d+) scenes/.exec(await page.getByTestId('scene-count').innerText())?.[1]);
      expect(header, `${fixture}: header ${header}, contact sheet ${sheet}`).toBe(sheet);
    }
  });

  test('an older draft is kept and can be returned to', async ({ page, context }) => {
    // A revision IS a new script and the old one stays — the department has
    // already marked the old one up. Nothing is deleted or overwritten.
    const org = await seedOrg('keep');
    await useSession(context, org);
    await page.goto('/scene?view=script');

    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);
    const firstCount = await page.getByTestId('scene-count').innerText();

    await upload(page, 'pdf-numbered.pdf');
    await expect(page.getByTestId('draft-select')).toBeVisible({ timeout: 60_000 });
    // AUTO-RETRYING. A one-shot read here samples the count before the second
    // draft's scenes render and reports the FIRST draft's number, which is
    // equal to `firstCount` and fails on entirely correct behaviour.
    await expect(page.getByTestId('scene-count')).not.toHaveText(firstCount);

    const options = await page.getByTestId('draft-select').locator('option').allInnerTexts();
    expect(options.length).toBe(2);
    expect(options[0]).toContain('pdf-numbered.pdf');

    // Back to the first. Its scenes are still there.
    const older = await page.getByTestId('draft-select').locator('option').nth(1)
      .getAttribute('value');
    await page.getByTestId('draft-select').selectOption(older ?? '');
    await expect(page.getByTestId('scene-count')).toHaveText(firstCount, { timeout: 30_000 });
    await expect(page.getByTestId('current-draft')).toContainText('pdf-standard.pdf');
  });
});

test.describe('a breakdown that predates the current parser', () => {
  /**
   * The gap this closes: a parser fix took an 85-page script from 1 scene to
   * 112, the stored breakdown kept its 1, and the de-duplication rule correctly
   * refused to make a second script row on re-upload — so the user had no way
   * to reach the fix at all, and nothing on screen said a fix existed.
   */
  test('is flagged, and re-parsing replaces it in place', async ({ page, context }) => {
    const org = await seedOrg('stale');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    // A fresh parse says nothing.
    await expect(page.getByTestId('stale-banner')).toHaveCount(0);
    const expected = await expectation('pdf-standard');

    // Age it exactly as a deploy would.
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let scriptId = '';
    try {
      const [row] = await sql<{ id: string }[]>`
        select id from scripts where org_id = ${org.orgId}::uuid order by created_at desc limit 1`;
      scriptId = row?.id ?? '';
      await sql`update scripts set parser_version = '0.0.1-old' where id = ${scriptId}::uuid`;
      // And damage the breakdown, so a successful re-parse is visible rather
      // than inferred: 15 scenes must come back from 2.
      await sql`
        delete from scenes where script_id = ${scriptId}::uuid
        and id not in (select id from scenes where script_id = ${scriptId}::uuid
                       order by order_key limit 2)`;
      await sql`update scripts set scene_count = 2 where id = ${scriptId}::uuid`;
    } finally {
      await sql.end({ timeout: 5 });
    }

    await page.reload();
    const banner = page.getByTestId('stale-banner');
    await expect(banner).toBeVisible();
    await expect(page.getByTestId('stale-from')).toHaveText('0.0.1-old');
    await expect(page.getByTestId('stale-to')).not.toHaveText('0.0.1-old');
    // The damaged breakdown is what is on screen, and both counts agree on it.
    await expect(page.getByTestId('scene-count')).toHaveText('2 scenes');

    await page.getByTestId('reparse').click();

    // Replaced in place: the full breakdown returns and the flag clears.
    await expect(page.getByTestId('scene-count'))
      .toHaveText(`${expected.scenes.length} scenes`, { timeout: 60_000 });
    await expect(page.getByTestId('stale-banner')).toHaveCount(0);

    // Header and contact sheet still agree — the invariant holds across a
    // re-parse, which is when a count is most likely to drift.
    const strip = await page.getByTestId('profile-strip').innerText();
    const header = Number(/(\d+) scenes/.exec(strip)?.[1]);
    expect(header).toBe(expected.scenes.length);

    // ONE script row, not two. The dedupe rule is untouched by re-parsing.
    const check = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await check`select id from scripts where org_id = ${org.orgId}::uuid`;
      expect(rows, 'a re-parse created a second script row').toHaveLength(1);
    } finally {
      await check.end({ timeout: 5 });
    }
  });

  test('its preview says which saved work would be disconnected, before anything is replaced', async ({ page, context }) => {
    const org = await seedOrg('stale-losses');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-standard.pdf');
    await expectBreakdown(page);

    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      // An older reader's breakdown, whose first scene the current one reads differently; and an analysis of it.
      const [row] = await sql<{ script: string; scene: string }[]>`
        select s.id as script, c.id as scene from scripts s join scenes c on c.script_id = s.id
        where s.org_id = ${org.orgId}::uuid order by c.order_key limit 1`;
      const [script, scene, other] = [row?.script ?? '', row?.scene ?? '', 'f'.repeat(64)];
      await sql`update scripts set parser_version = '0.0.1-old' where id = ${script}::uuid`;
      await sql`update scenes set fingerprint = ${other}, slug_fingerprint = ${other} where id = ${scene}::uuid`;
      await sql`
        insert into scene_analyses (org_id, script_id, breakdown_key, provider, model, prompt_version, parser_version, input_hash, cost_usd, is_current, status)
        values (${org.orgId}, ${script}::uuid, ${`p:${other}`}, 'fake', 'fake-1', 'v6', '0.0.1', 'stale-losses', 0, true, 'ok')`;
      const tagged = await page.request.post(`/api/scripts/${script}/operations`, {
        data: { kind: 'tag', category: 'props', text: 'Maps', sceneId: scene },
      });
      expect(tagged.ok(), await tagged.text()).toBe(true);
    } finally {
      await sql.end({ timeout: 5 });
    }

    await page.reload();
    await page.getByTestId('reparse-preview-button').click();
    const losses = page.getByTestId('preview-losses');
    await expect(losses.getByTestId('preview-orphaned')).toHaveText('1 paid analysis', { timeout: 60_000 });
    await losses.getByText('1 edit, listed here').click();
    await expect(losses.getByText('tags an element in this scene')).toBeVisible();
    // A preview: the old breakdown is still the one on the page.
    await expect(page.getByTestId('stale-from')).toHaveText('0.0.1-old');
  });
});

test.describe('the hydration race, pinned', () => {
  /**
   * PROOF OF MECHANISM, because the race itself will not reproduce on demand.
   *
   * It appeared four times — once locally, twice in one CI run, once earlier —
   * and never on a warm laptop, because hydration there completes in
   * milliseconds. Re-running proved only that it is rare. This test makes the
   * mechanism deterministic instead: DELAY the JavaScript, set a file, and
   * observe that the app does nothing at all.
   *
   * The value is the signature. A `change` event fired before React attaches
   * its handler is not slow, it is LOST — the page stays in EMPTY and
   * `scene-count` never appears. That reads like a slow parse and invites a
   * longer timeout, which cannot help, which is why it survived three
   * investigations.
   */
  test('a file set BEFORE hydration is silently ignored — the whole bug', async ({ page, context }) => {
    const org = await seedOrg('hydration');
    await useSession(context, org);

    // Hold the client bundle back so the race is certain rather than lucky.
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await page.route('**/_next/static/chunks/**', async (route) => {
      await held;
      await route.continue();
    });

    await page.goto('/scene', { waitUntil: 'commit' });
    // The input EXISTS — it is server-rendered. That is exactly the trap.
    await expect(page.locator('[data-testid="file-input"]')).toBeAttached();
    await expect(page.locator('[data-hydrated="true"]')).toHaveCount(0);

    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));

    // Nothing happens. Not slowly — at all.
    await page.waitForTimeout(1_000);
    await expect(page.getByTestId('scene-count')).toHaveCount(0);

    release();
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    // Still nothing: the event was lost, not queued. Hydrating later does not
    // deliver it, which is why the page sat in EMPTY until the 60s ceiling.
    await page.waitForTimeout(1_000);
    await expect(page.getByTestId('scene-count')).toHaveCount(0);

    // And the guarded helper works on the same page. A DIFFERENT fixture,
    // because re-setting the identical file leaves the input's value unchanged
    // and fires no `change` at all — a second way to lose an upload, and one
    // worth not confusing with the first.
    await upload(page, 'pdf-shooting-script.pdf');
    await expectBreakdown(page);
  });
});

test.describe('the failure instrument, pinned', () => {
  /**
   * THE HELPER'S MESSAGE IS ITSELF A DELIVERABLE, so it gets a test.
   *
   * `expectBreakdown` exists to turn "element(s) not found" into a cause. On
   * its first real CI sighting it half-worked: it proved the failure was NOT
   * the hydration race — `data-hydrated true`, `data-phase error` — and then
   * named none of the SIX paths that set `error`, because the reason lived in
   * a panel it was not reading.
   *
   * An instrument nobody exercises decays exactly like a guard nobody calls,
   * and it decays silently, because the only run that reads it is a failing
   * one. So this forces a refusal with a fixture that refuses every time, and
   * asserts the message that comes back carries the code, the status and the
   * server's own words.
   */
  test('names the CAUSE, not just the state, when the page refuses', async ({ page, context }) => {
    const org = await seedOrg('instrument');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    await upload(page, 'pdf-no-tounicode.pdf');

    // Reach the error state first, so the short timeout below is measuring the
    // instrument and not the parse.
    await expect(page.getByTestId('parse-error')).toBeVisible({ timeout: 60_000 });

    const message = await expectBreakdown(page, 2_000).then(
      () => { throw new Error('expectBreakdown resolved on a page that refused the file'); },
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );

    // The state, which it already reported.
    expect(message).toContain('data-phase     error');
    expect(message).toContain('data-hydrated  true');
    // The cause, which is the point of this test.
    expect(message).toContain('SCANNED_PDF_NO_TEXT_LAYER');
    expect(message).toMatch(/http status {4}[0-9]{3}\n/);
    // The API's verbatim wording, which sits inside a COLLAPSED <details> —
    // read with textContent for that reason. innerText would return '' here and
    // an empty field reads as "the server said nothing".
    expect(message).toMatch(/server said {4}\S/);
    expect(message).not.toMatch(/server said {4}\(no parse-error panel/);
  });

  /**
   * And the other half: the five error paths with no panel must not be
   * described as if somebody looked at one and found it empty.
   */
  test('says so plainly when there is no panel to read', async ({ page, context }) => {
    const org = await seedOrg('instrument-empty');
    await useSession(context, org);
    await page.goto('/scene?view=script');
    // No upload at all. The page sits in EMPTY, which is the shape every
    // hydration-race failure had.
    await expect(page.getByTestId('empty')).toBeVisible();

    const message = await expectBreakdown(page, 2_000).then(
      () => { throw new Error('expectBreakdown resolved on a page with no breakdown') },
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );

    expect(message).toContain('data-phase     empty');
    expect(message).toContain('(no parse-error panel — this failure is not a refusal)');
    // Never a bare blank, which is indistinguishable from a code that is ''.
    expect(message).not.toMatch(/error code {5}\n/);
  });
});
