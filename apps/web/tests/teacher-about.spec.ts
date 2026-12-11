/**
 * THE TEACHER'S ABOUT US ("CostumeAI Studio 30th november.html", his
 * `aboutOpen` pages): /about (Home), /about/innovations and /about/us, open to
 * anybody, signed in or not.
 *
 * What is asserted:
 *   - each page opens signed out and signed in, with his sub-nav as links;
 *   - his counters are the app's own counts, compared with the constants the
 *     page draws from (lib/about.ts) — never his 12, 8, 3;
 *   - Contact us, the Team card, the FAQ answer and the end band quote the
 *     platform's care settings: no Call or WhatsApp row while no phone is set,
 *     and the set phone, dialled and on WhatsApp, once one is; his hard-coded
 *     number appears nowhere;
 *   - the sub-nav lands on its section, an accordion opens, a slider moves by
 *     its arrow, an idea on the map is chosen, a film hub opens its card;
 *   - a reply to an open question reaches the care team's table.
 *
 * Motion is turned down where a test reads something that would otherwise
 * move under it (a slider's autoplay, a counter's count-up). Platform settings
 * are the platform's, so a test that changes one puts it back, whatever
 * happens, and the tests that touch them run one after another.
 */
import { expect, test, type Page } from '@playwright/test';

import { CONTENT_TYPE_COUNT, FAQ, INNOVATIONS, RESEARCH_OUTPUTS, ROLE_LOGIN_COUNT, STORY } from '../lib/about';
import { cutOffAtRight, squeezedText } from './cut-off';
import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/* The values care.spec.ts puts back: the e2e database's own care settings. */
const CARE = { software: 'help@costumeai.studio', hours: 'Mon–Sat · 10 am – 7 pm IST' };
/* Ofcom's range for drama (020 7946 0000–0999): a number that reaches nobody. */
const PHONE = '+44 20 7946 0018';
/* His hard-coded number, which must never be drawn: the phone is the platform's setting. */
const HIS_NUMBER = '9730093536';

async function setCare(key: string, value: string | null): Promise<void> {
  await withOwner(async (sql) => {
    if (value === null) await sql`update platform_settings set value = null where key = ${key}`;
    else await sql`update platform_settings set value = ${sql.json(value)} where key = ${key}`;
  });
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await pageReady(page);
  await expect(page.getByTestId('about-page')).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test('signed out, the three pages open with his sub-nav, his counters are the app’s own counts, and no phone row while none is set', async ({ page }) => {
  await setCare('care.emailSoftware', CARE.software);
  await setCare('care.hours', CARE.hours);
  await setCare('care.phone', null);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await open(page, '/about');
  await expect(page.getByTestId('about-nav-link')).toHaveCount(8);
  await expect(page.locator('[data-testid="about-nav-link"][data-section="home"]')).toHaveAttribute('aria-current', 'location');
  await expect(page.getByTestId('about-home')).toBeVisible();
  await expect(page.getByTestId('about-flag')).toHaveCount(10);
  // Signed out, an open question asks you to sign in rather than show a form that cannot send.
  await expect(page.getByTestId('about-question')).toHaveCount(6);
  await expect(page.getByTestId('about-question-sign-in')).toHaveCount(6);
  await expect(page.getByTestId('about-question-send')).toHaveCount(0);

  await open(page, '/about/innovations');
  // His 7 December banner carries the count and a tag per idea where his hero's jump chips were.
  await expect(page.getByTestId('about-idea-count')).toHaveText(String(INNOVATIONS.length));
  await expect(page.getByTestId('about-innovation')).toHaveCount(INNOVATIONS.length);
  await expect(page.getByTestId('about-banner-tag')).toHaveCount(INNOVATIONS.length);

  await open(page, '/about/us');
  const stat = (key: string) => page.locator(`[data-testid="about-stat"][data-stat="${key}"]`);
  await expect(stat('content-types')).toHaveText(String(CONTENT_TYPE_COUNT));
  await expect(stat('role-logins')).toHaveText(String(ROLE_LOGIN_COUNT));
  await expect(stat('research-outputs')).toHaveText(String(RESEARCH_OUTPUTS.length));
  // The care settings, not his placeholder address and number.
  await expect(page.getByTestId('about-contact-email')).toHaveAttribute('href', `mailto:${CARE.software}`);
  await expect(page.getByTestId('about-contact-hours')).toContainText(CARE.hours);
  // Customer care's call form, opened at the form (0152).
  await expect(page.getByTestId('about-contact-schedule')).toHaveAttribute('href', '/care?call=1#call');
  await expect(page.getByTestId('about-contact-call')).toHaveCount(0);
  await expect(page.getByTestId('about-contact-whatsapp')).toHaveCount(0);
  await expect(page.getByTestId('about-end-phone')).toHaveCount(0);
  await expect(page.getByTestId('about-team-phone')).toHaveText('The number on Customer care');
  await expect(page.getByTestId('about-page')).not.toContainText(HIS_NUMBER);
});

test('signed in, a set phone is what Contact us dials and messages, and what the Team card, the FAQ and the end band quote', async ({ page, context }) => {
  const org = await seedOrg('about-phone');
  await useSession(context, org);
  try {
    await setCare('care.phone', PHONE);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '/about/us');
    await expect(page.getByTestId('about-contact-call')).toHaveAttribute('href', 'tel:+442079460018');
    await expect(page.getByTestId('about-contact-call')).toContainText(PHONE);
    await expect(page.getByTestId('about-contact-whatsapp')).toHaveAttribute('href', 'https://wa.me/442079460018');
    await expect(page.getByTestId('about-team-phone')).toHaveText(PHONE);
    await expect(page.getByTestId('about-end-phone')).toContainText(PHONE);

    // The FAQ: his Support theme opens in place, and its first answer quotes the platform's phone.
    const support = FAQ.find((t) => t.title.startsWith('Support'));
    expect(support, 'the FAQ has a Support theme').toBeDefined();
    const card = page.locator(`[data-testid="about-faq-card"][data-theme="${support?.title ?? ''}"]`);
    await card.getByTestId('about-faq-open').click();
    await expect(card).toHaveAttribute('data-open', 'true');
    // The question that quotes the phone, found by its own words, not by where it sits.
    const touch = card.locator('[data-testid="about-faq-question"][data-q="How do I get in touch?"]');
    await expect(touch).toHaveAttribute('data-open', 'true');
    await expect(touch.getByTestId('about-faq-answer')).toContainText(`Call or WhatsApp ${PHONE}`);
    await page.keyboard.press('Escape');
    await expect(card).toHaveAttribute('data-open', 'false');
    await expect(page.getByTestId('about-page')).not.toContainText(HIS_NUMBER);
  } finally {
    await setCare('care.phone', null);
  }
});

test('the sub-nav lands on its section; an accordion opens; a slider moves by its arrow; the map and the globe choose by click', async ({ page, context }) => {
  const org = await seedOrg('about-nav');
  await useSession(context, org);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await open(page, '/about/us');
  await page.locator('[data-testid="about-nav-link"][data-section="faq"]').click();
  await expect(page).toHaveURL(/\/about\/us#faq$/);
  await expect(page.locator('#faq')).toBeInViewport();
  await page.locator('[data-testid="about-nav-link"][data-section="team"]').click();
  await expect(page).toHaveURL(/\/about\/us#team$/);
  await expect(page.locator('#team')).toBeInViewport();

  // His accordion: the first open to start with; opening another closes it.
  const belief = (title: string) => page.locator(`[data-testid="about-belief"][data-title="${title}"]`);
  await expect(belief('Looks come from the script')).toHaveAttribute('data-open', 'true');
  await belief('Budgets are part of design').getByRole('button').click();
  await expect(belief('Budgets are part of design')).toHaveAttribute('data-open', 'true');
  await expect(belief('Looks come from the script')).toHaveAttribute('data-open', 'false');

  // The story slider, moved by its own arrow (autoplay is off with motion turned down).
  await expect(page.locator('[data-testid="about-slider-page"][data-slider="story"]')).toHaveText('01 / 04');
  await page.locator('[data-testid="about-slider-next"][data-slider="story"]').click();
  await expect(page.locator('[data-testid="about-slider"][data-slider="story"]')).toHaveAttribute('data-index', '1');
  await expect(page.locator('[data-testid="about-slider-page"][data-slider="story"]')).toHaveText('02 / 04');
  await page.locator('[data-testid="about-slider-prev"][data-slider="story"]').click();
  await expect(page.locator('[data-testid="about-slider-page"][data-slider="story"]')).toHaveText('01 / 04');

  // The sub-nav reaches his other two pages.
  await page.locator('[data-testid="about-nav-link"][data-section="inn"]').click();
  await expect(page).toHaveURL(/\/about\/innovations$/);
  await pageReady(page);
  // An idea chosen on the map, by its identity; its card says what it feeds and what feeds it.
  // Its circle, not the group's middle: the group spans the circle and its label, with empty space between.
  await page.locator('[data-testid="about-idea"][data-idea="bd"] circle').click();
  await expect(page.getByTestId('about-idea-card')).toHaveAttribute('data-idea', 'bd');
  await expect(page.getByTestId('about-idea-card')).toContainText('Budgeting');
  // A banner tag puts its idea on the stage, by its identity.
  await page.locator('[data-testid="about-banner-tag"][data-idea="ap"]').click();
  await expect(page.getByTestId('about-banner-stage')).toHaveAttribute('data-idea', 'ap');

  await page.locator('[data-testid="about-nav-link"][data-section="home"]').click();
  await expect(page).toHaveURL(/\/about$/);
  await pageReady(page);
  // A film hub, chosen by its chip, opens its card with the directory and the discussion room.
  await page.locator('[data-testid="about-hub-chip"][data-hub="nol"]').click();
  await expect(page.getByTestId('about-hub-card')).toHaveAttribute('data-hub', 'nol');
  await expect(page.getByTestId('about-hub-find')).toHaveAttribute('href', '/graphic-designers?q=Lagos');
  await expect(page.getByTestId('about-hub-room')).toHaveAttribute('href', '/discussion');
  // "Find designers in Lagos" opens the directory already searched for Lagos.
  await page.getByTestId('about-hub-find').click();
  await expect(page.getByTestId('cm-search')).toHaveValue('Lagos');
});

test('a reply to an open question reaches the care team as a message, with the phone given', async ({ page, context }) => {
  const org = await seedOrg('about-reply');
  await useSession(context, org);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/about');
  const card = page.locator('[data-testid="about-question-reply"][data-question="02"]');
  await card.getByTestId('about-question-phone').pressSequentially('+44 20 7946 0099');
  await card.getByTestId('about-question-text').pressSequentially('Publish the rate guides per city.');
  await card.getByTestId('about-question-send').click();
  await expect(card.getByTestId('about-question-note')).toHaveText('Sent to the team. They reply by email or phone.');
  await expect.poll(async () => withOwner((sql) => sql<{ subject: string; body: string; contact: string | null; page: string | null }[]>`
    select subject, body, contact, page from care_messages where org_id = ${org.orgId}::uuid`)).toEqual([{
    subject: 'Open question 02: What does a fair price look like?',
    body: 'Publish the rate guides per city.',
    contact: '+44 20 7946 0099',
    page: '/about',
  }]);
});

test('at a phone’s width his three moves stack, and his team reads two a row or one', async ({ page }) => {
  // Reduced motion: every section is there at once, rather than rising as the page scrolls.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/about');
  await expect(page.getByTestId('about-move')).toHaveCount(3);
  // Side by side, the open one's points were cut at the edge and the other two were slivers.
  await expect.poll(() => cutOffAtRight(page, '.sv-hm-mv')).toEqual([]);
  await expect.poll(() => squeezedText(page, '.sv-hm-mv')).toEqual([]);
  await page.goto('/about/us');
  // His floating tiles lay across the hero's words: a phone does without them.
  await expect(page.locator('.sv-ab-float')).toBeHidden();
  await expect(page.getByTestId('about-team-card')).not.toHaveCount(0);
  // Four columns of 55px: a few letters a line.
  await expect.poll(() => squeezedText(page, '[data-testid="about-team"]')).toEqual([]);
  await expect.poll(() => cutOffAtRight(page, '[data-testid="about-team"]')).toEqual([]);
  // Two columns of "Who we are" cut the story card at the edge: they stack.
  // (Its story is a slider: the slides not shown wait past the edge by design, so the check reads the words beside
  // it and the slide a visitor opens on.)
  await expect.poll(() => cutOffAtRight(page, '[data-testid="about-who"] .sv-ab-2 > div:first-child')).toEqual([]);
  await expect.poll(() => cutOffAtRight(page, `[data-testid="about-story"][data-story="${STORY[0]?.no ?? ''}"]`)).toEqual([]);
  // Innovations: his three step pills wrap rather than run off the edge, and the services beside the consulting
  // desk (on Innovations since his 7 December file) stack rather than cut the desk's cards at the edge.
  await page.goto('/about/innovations');
  await expect(page.getByTestId('about-consult-desk')).not.toHaveCount(0);
  await expect.poll(() => cutOffAtRight(page, '[data-testid="about-services"]')).toEqual([]);
  await expect(page.locator('.sv-in-pipe')).not.toHaveCount(0);
  await expect.poll(() => cutOffAtRight(page, '.sv-in-pipe')).toEqual([]);
});
