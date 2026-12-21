/**
 * EVERY SYNTHETIC SCRIPT, IN EVERY FORMAT, UPLOADED THROUGH THE PICKER AND
 * WALKED THE WAY A PERSON WOULD.
 *
 * Sir's point on the call: we hand things over without ourselves uploading a
 * script, clicking through it and looking at whether the screen breaks, and
 * he named songs, web series and live concerts among the kinds it must hold
 * up on. This is that, done by the suite. For every `script.<ext>` under
 * packages/screenplay-parser/test/synthetic/<id>/ — found by listing the
 * folder at run time, so a new script or format is picked up without touching
 * this file — it:
 *
 *   1. seeds a fresh studio, opens /scene, presses "Attach script" and picks
 *      the file in the real file chooser (never `setInputFiles` on the hidden
 *      input: the picker's `accept` list is part of what is under test);
 *   2. checks the page agrees with what the API parsed: the scene count in
 *      four places, the warnings, and — by walking every scene with the arrow
 *      keys, matched by scene id — every card, heading, label and cast. At 1440
 *      on the page the upload left, never reloaded (the browser's own load of
 *      the draft); at 1024 and 390 after loading the draft by its id (the
 *      server's). Two paths to one screen, so both are compared;
 *   3. at 1440, 1024 and 390 px: nothing reaches past the right edge (any
 *      element of the page, and any card), nothing on a phone is squeezed to a
 *      few letters a line, nothing throws, nothing logs an error, the first scene's panel
 *      and one character's script open and render, and a full-page picture is
 *      saved for a person to look at;
 *   4. at 1440, opens the other Scene Studio views of the same draft.
 *
 * ── WHAT FAILS AND WHAT IS ONLY RECORDED ──
 *
 * FAILS (a red test): the screen breaking, or the screen disagreeing with what
 * the parser produced — a UI defect by definition.
 *
 * ALSO FAILS, AND IS SHOWN APART: a document that is not a screenplay
 * (truth.json `screenplay: false`) presented as a confident breakdown — no
 * warning on screen, or a cast member the document never names. The page shows
 * the parser faithfully there; the claim is the product's, and it starts in the
 * parser. The gallery draws such a row purple, not red, when nothing else in it
 * failed, and counts it on its own.
 *
 * RECORDED, never failed: the parser disagreeing with truth.json (scene count,
 * headings, printed numbers, names). The synthetic README calls the truth a
 * measurement, and `check.mts` owns that comparison with an aligned view this
 * file does not repeat. The gallery shows every such difference in amber.
 *
 * NOT OFFERED: a file the picker's `accept` list does not take (j's .docx
 * before the Word upload lands) is not forced past the picker. The row checks
 * that the picker refuses it, PRINTS a line saying what was not uploaded and
 * why, and shows grey in the gallery. A format truth.json DECLARES and the
 * picker no longer offers fails instead: that is a regression, not a gap.
 *
 * ── HOW TO RUN IT, AND WHAT TO DO AFTER ──
 *
 *   npx playwright test tests/synthetic-scripts-ui.spec.ts --workers=1 --output <new folder>
 *
 * from apps/web, under the e2e lock, kept awake, with the port variables set:
 * on this Mac, the browser-run block in docs/checks.md §6. The servers' ports
 * are read in tests/ports.ts (E2E_WEB_PORT, E2E_API_PORT, E2E_FAKE_SOURCES_PORT);
 * the services' in playwright.config.ts (POSTGRES_PORT, MINIO_PORT, REDIS_PORT,
 * SMTP_PORT or MAILPIT_SMTP_PORT) and fixtures.ts (POSTGRES_PORT). Unset, they
 * are the stock ports. The synthetic README says the same at more length.
 * Then open <output>/synthetic-walk/index.html: the gallery is written into the
 * run's own output folder (`--output`; by default apps/web/test-results), which
 * Playwright empties at the start of the next run into that folder — so it
 * holds this run's rows only. COPY IT before running into the same folder.
 * Not timed yet (reckoned at under an hour); `--grep "j-indian"` runs one script.
 * Every test here carries @synthetic, so a full-suite run can say whether it
 * included or excluded them (`--grep-invert @synthetic`).
 *
 * One test per row, so one broken format never hides the others. Rows are
 * independent: each seeds its own org, because the API returns the existing
 * script for the same bytes in the same project.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  expect, test, type BrowserContext, type Locator, type Page, type Response,
} from '@playwright/test';
// The roster key rule, from the parser's browser-safe subpath — the same one the page uses.
import { cueIdentity } from '@costume/screenplay-parser/speech';

import type { Scene } from '../lib/api';
import { NO_HEADING, frameLabel, spokenLabel } from '../lib/scene-frame';
import { pageThroughScenes, scenePageQuery } from '../lib/scene-listing';
import { cutOffAtRight, squeezedText } from './cut-off';
import { expectBreakdown, pageReady, seedOrg, useSession, WEB_BASE } from './fixtures';
import {
  compareToTruth, enumerateSynthetic, inventedCast, MIN_KINDS, multisetDiff, newRecord, offeredBy,
  PARSE_ERROR_CODES, rowTitle, setSummary, shotFile, walkOut, writeGallery, writeRecord,
  type RowRecord, type SeenScene, type SyntheticRow,
} from './synthetic-walk';

const SET = enumerateSynthetic();

/** Widest first: the upload happens at a desk; the phone is the last look. */
const WIDTHS = [1440, 1024, 390] as const;

/** The other Scene Studio views of one draft (components/SceneStudioTabs.tsx), visited at 1440. */
const VIEWS: readonly { tab: string; path: string }[] = [
  { tab: 'flow', path: '/scene/flow' },
  { tab: 'costume', path: '/costume' },
  { tab: 'looks', path: '/scene/looks' },
];

/**
 * DESIGNED ANSWERS, NOT FAILURES — each named with its reason, as the visual
 * tour does, so every other failed load still fails the row. How many were
 * let through is printed per row.
 */
const DESIGNED: readonly { why: string; matches: (status: number, method: string, at: string) => boolean }[] = [
  {
    why: 'DevBanner asks on every page whether the development sign-in is live; a production build answers 404 (lib/dev-login.ts)',
    matches: (status, method, at) => status === 404 && at === '/api/dev-login',
  },
];

/** A parse the API refused, which the page must then show by its code. 5xx is never a refusal. */
const isRefusal = (status: number, method: string, at: string): boolean =>
  method === 'POST' && at === '/api/scripts' && status >= 400 && status < 500;

interface Watch {
  /** Where the row is, so a problem says which width and which step. */
  where: string;
  problems: string[];
  designed: number;
}

/** Page errors, console errors and failed loads, for the whole row. A failed load is named by its address. */
function watch(page: Page): Watch {
  const w: Watch = { where: 'opening /scene', problems: [], designed: 0 };
  page.on('pageerror', (e) => { w.problems.push(`${w.where}: the page threw ${e.message.slice(0, 300)}`); });
  page.on('console', (m) => {
    // "Failed to load resource" names no address; the response listener below reports it by its path.
    if (m.type() !== 'error' || m.text().startsWith('Failed to load resource')) return;
    w.problems.push(`${w.where}: console error ${m.text().slice(0, 300)}`);
  });
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const at = new URL(r.url()).pathname;
    const method = r.request().method();
    if (DESIGNED.some((d) => d.matches(r.status(), method, at)) || isRefusal(r.status(), method, at)) {
      w.designed += 1;
      return;
    }
    w.problems.push(`${w.where}: ${r.status()} ${method} ${at}`);
  });
  return w;
}

function expectNoProblems(w: Watch): void {
  expect(w.problems, `${w.where}: the page threw, logged an error or failed a load`).toEqual([]);
}

/**
 * A CLAIM THE PAGE MAKES ABOUT A DOCUMENT THAT IS NOT A SCREENPLAY. Soft, so the
 * other widths are still walked and pictured; recorded on its own, so the
 * gallery can tell this from the page breaking. Exactly one soft failure per
 * recorded entry: the row's end counts its other failures by that.
 */
function claimCheck(rec: RowRecord, wrong: boolean, what: string): void {
  if (wrong) rec.notScreenplay.push(what);
  expect.soft(wrong, `not a screenplay: ${what}`).toBe(false);
}

/**
 * NOTHING PAST THE RIGHT EDGE, AND AT A PHONE'S WIDTH NOTHING SQUEEZED.
 *
 * Every page walked here renders inside the studio frame, and the frame clips
 * sideways overflow (`.sv-root { overflow-x: clip }`, app/studio-app.css). So
 * the document never scrolls sideways, and `scrollWidth - clientWidth` stays 0
 * while a warning or a slug is cut off at the edge: tests/cut-off.ts records a
 * 390px page that passed that check with half its cards cut off. So every
 * element in <main> is asked where it ends, and on a phone whether its text has
 * room to be read. The document check stays only for what renders outside the
 * frame, into <body>, which the frame does not clip.
 *
 * Polled, so a layout still settling is given its time. A poll passes on its
 * first good answer, so this checks the settled page and cannot see a later
 * widening; the picture taken straight after is for a person to see that.
 * Called only once the content is on screen: on an empty page, nothing is cut off.
 */
async function expectNothingCutOff(page: Page, where: string, width: number): Promise<void> {
  await expect.poll(() => cutOffAtRight(page, 'main#main'), { message: `${where}: content past the right edge` }).toEqual([]);
  if (width < 700) {
    await expect.poll(() => squeezedText(page, 'main#main'), { message: `${where}: text squeezed to a few letters a line` }).toEqual([]);
  }
  await expect.poll(
    () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    { message: `${where}: the document scrolls sideways (scrollWidth - clientWidth, px)` },
  ).toBeLessThanOrEqual(1);
}

async function shoot(page: Page, rec: RowRecord, what: string, label: string): Promise<void> {
  const file = shotFile(rec.id, rec.ext, what);
  const out = walkOut(test.info().project.outputDir);
  mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
  // Finite transitions are run to their end first: a side menu caught mid-slide reads as a broken layout in the gallery.
  await page.screenshot({ path: path.join(out, file), fullPage: true, animations: 'disabled' });
  rec.shots.push({ label, file });
}

interface Uploaded {
  /** The POST /api/scripts answers this upload produced, in order. */
  posts: { status: number; body: Record<string, unknown> }[];
  /** data-phase as it changed, consecutive repeats folded. */
  phases: string[];
  ms: number;
  /** The first answer asked for a password, the panel offered to unlock, and the truth's password was typed. */
  passwordTyped: boolean;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});

/**
 * PRESS "ATTACH SCRIPT" AND PICK THE FILE, as a person does, then wait for the
 * page to settle in `ready` or `error`. The phase sequence is recorded by a
 * MutationObserver so a flash of `ready`, or `error` then `ready`, is caught.
 */
async function uploadThroughPicker(page: Page, file: string, password: string | null): Promise<Uploaded> {
  const studio = page.getByTestId('scene-studio');
  await expect(studio).toHaveAttribute('data-hydrated', 'true', { timeout: 30_000 });
  await page.evaluate(() => {
    // Each record's OLD value, then the value at the end: a batch of two changes still yields both.
    const seen: string[] = [];
    (window as unknown as { synPhases: string[] }).synPhases = seen;
    const el = document.querySelector('[data-testid="scene-studio"]');
    if (el === null) return;
    new MutationObserver((records) => {
      for (const r of records) seen.push(r.oldValue ?? '(none)');
    }).observe(el, { attributes: true, attributeFilter: ['data-phase'], attributeOldValue: true });
  });
  const responses: Response[] = [];
  const onResponse = (r: Response): void => {
    if (r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/scripts') responses.push(r);
  };
  page.on('response', onResponse);
  let passwordTyped = false;
  try {
    const started = Date.now();
    const chooser = page.waitForEvent('filechooser');
    await page.getByTestId('attach').click();
    const picker = await chooser;
    expect(picker.isMultiple(), 'the picker takes one script at a time').toBe(false);
    await picker.setFiles(file);
    await expect(studio, 'the upload settles').toHaveAttribute('data-phase', /^(ready|error)$/, { timeout: 90_000 });
    const panel = page.getByTestId('parse-error');
    // Bounded: not every error path renders the refusal panel, and an unbounded read would wait out the test.
    if (password !== null && await studio.getAttribute('data-phase') === 'error'
      && await panel.getAttribute('data-code', { timeout: 5_000 }).catch(() => null) === 'PDF_PASSWORD_REQUIRED') {
      // A locked PDF the truth gives a password for: type it, as a person would, and go on.
      // Any other refusal is left on screen for the caller, which records it against the truth.
      await page.getByTestId('pdf-password').fill(password);
      await page.getByRole('button', { name: 'Unlock and parse' }).click();
      passwordTyped = true;
      await expect.poll(() => responses.length, { message: 'the password went with a second upload' }).toBe(2);
      await expect(studio, 'the unlocked upload settles').toHaveAttribute('data-phase', /^(ready|error)$/, { timeout: 90_000 });
    }
    const ms = Date.now() - started;
    const posts = await Promise.all(responses.map(async (r) => ({
      status: r.status(),
      body: asRecord(await r.json().catch(() => null)),
    })));
    const raw = await page.evaluate(() => [
      ...((window as unknown as { synPhases?: string[] }).synPhases ?? []),
      document.querySelector('[data-testid="scene-studio"]')?.getAttribute('data-phase') ?? '(none)',
    ]);
    const phases = raw.filter((p, i) => i === 0 || p !== raw[i - 1]);
    return { posts, phases, ms, passwordTyped };
  } finally {
    page.off('response', onResponse);
  }
}

/** Every scene of the draft from the API, every page of it — the listing the screen is compared against. */
async function listScenes(page: Page, scriptId: string): Promise<Scene[]> {
  return pageThroughScenes(async (cursor) => {
    const r = await page.request.get(`${WEB_BASE}/api/scripts/${scriptId}/scenes?${scenePageQuery(cursor)}`);
    const body: unknown = await r.json().catch(() => null);
    return { ok: r.ok(), status: r.status(), body };
  });
}

/** A locator for one card, BY ITS SCENE ID — never by position or by heading text. */
const cardOf = (page: Page, id: string): Locator =>
  page.locator(`[data-testid="scene-card"][data-scene-id=${JSON.stringify(id)}]`);

/** Text matched as itself inside a RegExp: a printed scene number may carry a `.` or a `(`. */
const literally = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Open a scene by clicking its card — on the card's label, which every card
 * has (an omitted one too) and which is never one of the card's own buttons:
 * a click that landed on "Approve" would write to the log.
 */
async function openFirstScene(page: Page, id: string): Promise<void> {
  await cardOf(page, id).getByTestId('scene-number').click();
  await expect(page.getByTestId('scene-panel'), 'the first scene opens from its card').toHaveAttribute('data-scene-id', id);
}

interface WalkResult {
  seen: SeenScene[];
  /**
   * The first scene, in the listing's order, with a name key that one cue alone holds: where the
   * character page is opened from. Null only when no cue carries a name key, which the walk asserts.
   */
  characterAt: { index: number; key: string } | null;
}

/**
 * EVERY SCENE, ONE AT A TIME, BY IDENTITY. From the first scene (opened by
 * its card), the right arrow until the end. At each step the panel must name the scene the
 * listing says comes next, its card must be on screen inside the strip and not
 * overflow, and card, panel and listing must agree on the heading, the label
 * and the cast. One more press must not move: the sheet holds exactly the
 * listing's scenes. The count of scenes reached is the screen's count.
 */
async function walkEveryScene(page: Page, listing: Scene[], width: number): Promise<WalkResult> {
  const panel = page.getByTestId('scene-panel');
  const showNumbers = listing.some((s) => s.displayNumber !== null);
  const seen: SeenScene[] = [];
  let characterAt: WalkResult['characterAt'] = null;
  const first = listing[0];
  if (first === undefined) return { seen, characterAt };
  // The caller opened the first scene from its card; the walk starts there.
  await expect(panel, `@${width}px: the walk starts on the first scene`).toHaveAttribute('data-scene-id', first.id);
  for (const [i, scene] of listing.entries()) {
    const where = `@${width}px, scene ${i + 1} of ${listing.length}`;
    if (i > 0) await page.keyboard.press('ArrowRight');
    await expect(panel, `${where}: the panel follows the arrow key to the listing's next scene`)
      .toHaveAttribute('data-scene-id', scene.id);
    const card = cardOf(page, scene.id);
    await expect(card, `${where}: its card is rendered`).toBeVisible();
    await expect.poll(() => card.evaluate((el) => {
      const strip = el.closest('[data-testid="scene-strip"]');
      if (strip === null) return 'not inside the strip';
      const a = el.getBoundingClientRect();
      const b = strip.getBoundingClientRect();
      return a.left >= b.left - 1 && a.right <= b.right + 1 ? 'in view' : `card ${Math.round(a.left)}–${Math.round(a.right)}, strip ${Math.round(b.left)}–${Math.round(b.right)}`;
    }), { message: `${where}: the strip scrolls the selected card into view` }).toBe('in view');
    await expect.poll(() => card.evaluate((el) => el.scrollWidth - el.clientWidth), {
      message: `${where}: the card overflows sideways (scrollWidth - clientWidth, px)`,
    }).toBeLessThanOrEqual(1);

    // The parser's heading; where it found none, the page's one phrase for that (NO_HEADING), never a blank.
    const heading = scene.slug.trim() === '' ? NO_HEADING : scene.slug;
    await expect(panel.getByTestId('panel-slug'), `${where}: the panel's heading is the parser's`).toHaveText(heading);
    if (scene.omitted) {
      await expect(card.getByTestId('omitted-mark'), `${where}: an omitted scene says so`).toBeVisible();
    } else {
      await expect(card.getByTestId('scene-slug'), `${where}: the card's heading is the parser's`).toHaveText(heading);
    }
    // THE LABEL A PERSON READS ALOUD, asserted in every case, in the words of the page's one label
    // rule (frameLabel): the printed number as printed, else our count `#n`, and "no number" for a
    // scene the script left unnumbered among numbered ones — card, omitted card and panel alike.
    // The rule's words are pinned in unit/scene-frame.test.ts. Asserted apart from them: our count
    // stands in only where the script prints no number at all, since a scene left unnumbered among
    // numbered ones is where a `displayNumber ?? #n` fallback would come back (the repo rules' fifth
    // shape: a label is an identity). And the card's accessible name opens with the same label,
    // marker included (spokenLabel): the second rendering of one fact.
    const label = frameLabel(scene, showNumbers);
    expect(label.ours, `${where}: our count stands in only where the script prints no number at all`).toBe(!showNumbers);
    await expect(panel.getByTestId('panel-number'), `${where}: the panel's label`).toHaveText(label.text);
    await expect(card.getByTestId('scene-number'), `${where}: the card's label`).toHaveText(label.text);
    const spoken = spokenLabel(label);
    const opener = scene.omitted
      ? card.getByRole('button', { name: `${spoken}, omitted`, exact: true })
      : card.getByRole('button', { name: new RegExp(`^${literally(spoken)}: `) });
    await expect(opener, `${where}: the card's accessible name opens with "${spoken}"`).toHaveCount(1);

    const cues = scene.characters.map((c) => c.cue);
    const rows = panel.getByTestId('panel-cast').locator('li[data-cue]');
    await expect(rows, `${where}: the panel lists every speaker the parser found`).toHaveCount(cues.length);
    const shown = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-cue') ?? ''));
    expect(multisetDiff(cues, shown), `${where}: the panel's cast is the parser's cast`).toEqual({ missing: [], extra: [] });
    if (!scene.omitted) {
      // THE CARD'S NAMES ARE THE PARSER'S: every one by its cue (a crowd's too, which its box cuts
      // short), and those heard but not seen marked so — the card's whole costume claim.
      const names = card.getByTestId('scene-cast').locator('[data-cue]');
      await expect(names, `${where}: the card holds one name per speaker`).toHaveCount(cues.length);
      const onCard = await names.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid') === 'voice-only' ? 'voice only' : 'on camera'}: ${e.getAttribute('data-cue') ?? ''}`));
      const want = scene.characters.map((c) => `${c.physicallyPresent ? 'on camera' : 'voice only'}: ${c.cue}`);
      expect(multisetDiff(want, onCard), `${where}: the card's names are the parser's, voice-only ones marked`).toEqual({ missing: [], extra: [] });
    }
    if (!scene.omitted && cues.length === 0) {
      await expect(card.getByTestId('scene-cast'), `${where}: a card with nobody speaking says so`).toContainText('no speaking cast');
    }
    if (!scene.omitted && cues.length > 2) {
      await expect(card.getByTestId('scene-cast-count'), `${where}: the card counts its cast`).toHaveText(`${cues.length} speaking in all`);
    }
    // A SPEAKER'S SCRIPT IS ONE CLICK AWAY, exactly for every cue that carries a name key: the panel
    // renders the link when `cueIdentity(cue)` is not null (ScenePanel), so that is what is asserted,
    // not whether a link happens to be there. Dropping or hiding the link fails here.
    const keys = scene.characters.map((c) => cueIdentity(c.cue)).filter((k): k is string => k !== null);
    await expect(panel.getByTestId('cast-script'), `${where}: one script link per speaker whose cue carries a name key`)
      .toHaveCount(keys.length);
    if (characterAt === null) {
      // Opened by its key, never by the link's place in the list: a key two cues of this scene share
      // (`CAPT. VIKTORIA` and `CAPT VIKTORIA`) names two links, so the first key held by one is taken.
      const key = keys.find((k) => keys.indexOf(k) === keys.lastIndexOf(k));
      if (key !== undefined) {
        const link = panel.locator(`[data-testid="cast-script"][data-key=${JSON.stringify(key)}]`);
        await expect(link, `${where}: ${key}'s script is one click away`).toBeVisible();
        characterAt = { index: i, key };
      }
    }
    seen.push({
      // The parser's heading, blank where it found none: the gallery counts blank headings from this.
      slug: scene.slug,
      label: label.text,
      printed: !label.ours && !label.missing,
      cues: shown,
      omitted: scene.omitted,
    });
  }
  const last = listing[listing.length - 1];
  if (last !== undefined) {
    // The same key that moved the panel at every step above must now move it nowhere. Two frames
    // first, so a late move would have landed before the panel is read.
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(); }); }); }));
    await expect(panel, `@${width}px: there is no scene after the listing's last`).toHaveAttribute('data-scene-id', last.id);
  }
  // The character page stands down only when its premise fails: no cue anywhere carries a name key.
  const keyed = listing.filter((s) => s.characters.some((c) => cueIdentity(c.cue) !== null)).length;
  expect(characterAt !== null || keyed === 0,
    `@${width}px: ${keyed} scene(s) have a cue with a name key, and no panel offered one key on a link of its own`).toBe(true);
  return { seen, characterAt };
}

/** Back with the left arrow to the scene that links a character, then click that character's script. */
async function openCharacter(page: Page, listing: Scene[], at: { index: number; key: string }, width: number): Promise<void> {
  const panel = page.getByTestId('scene-panel');
  for (let i = listing.length - 1; i > at.index; i -= 1) {
    await page.keyboard.press('ArrowLeft');
    const back = listing[i - 1];
    if (back !== undefined) await expect(panel, `@${width}px: back with the left arrow`).toHaveAttribute('data-scene-id', back.id);
  }
  const link = panel.locator(`[data-testid="cast-script"][data-key=${JSON.stringify(at.key)}]`);
  await expect(link, `@${width}px: the character's script link`).toBeVisible();
  await link.click();
  await page.waitForURL((u) => u.pathname === '/scene/character', { timeout: 30_000 });
  await pageReady(page);
  await expect(page.getByTestId('sides-head'), `@${width}px: the character page opens on that character`).toHaveAttribute('data-key', at.key);
  await expect(page.getByTestId('sides-name'), `@${width}px: the character page names them`).not.toHaveText('');
  await expect(page.getByTestId('sides-scene').first(), `@${width}px: the character page lists their scenes`).toBeVisible();
  // BY SCENE ID: every scene whose parsed cast has them is on their page. The page may hold more
  // (it also reads cues in the scene's lines), so this is containment, not equality.
  const theirs = listing.filter((s) => s.characters.some((c) => cueIdentity(c.cue) === at.key));
  expect(theirs.length, `@${width}px: the scene the link was found in has ${at.key} in its parsed cast`).toBeGreaterThan(0);
  for (const s of theirs) {
    await expect(page.locator(`[data-testid="sides-scene"][data-scene=${JSON.stringify(s.id)}]`),
      `@${width}px: scene ${s.index + 1} has ${at.key} in its parsed cast, and is on their page`).toBeAttached();
  }
  // "N of M": M is the whole draft, so a page that loaded only some of the scenes says so here.
  await expect(page.getByTestId('sides-scene-count'), `@${width}px: their page counts against the whole draft`)
    .toHaveText(new RegExp(`^\\s*\\d+ of ${listing.length}\\s*$`));
  await expect(page.getByText('Application error'), `@${width}px: the character page did not crash`).toHaveCount(0);
}

let current: RowRecord | null = null;

test.describe('synthetic scripts, uploaded through the picker and walked like a person @synthetic', () => {
  test.afterEach(async ({}, testInfo) => {
    const rec = current;
    current = null;
    if (rec === null) return;
    rec.status = rec.status === 'not offered' && testInfo.status === 'passed' ? 'not offered' : testInfo.status ?? 'unknown';
    // The first line of each failure, colour codes out — a soft failure does not stop the row, so there may be several.
    const lines = testInfo.errors.map((e) => (e.message ?? String(e.value ?? ''))
      .replace(/\u001b\[[0-9;]*m/g, '')
      .split('\n').find((l) => l.trim() !== '')?.trim().slice(0, 300) ?? '(no message)');
    rec.error = lines.length === 0 ? null : lines.join(' ‖ ');
    // Every claim recorded failed the row once, softly; anything beyond those is the page, or the run.
    rec.otherFailures = Math.max(0, testInfo.errors.length - rec.notScreenplay.length);
    writeRecord(rec, walkOut(testInfo.project.outputDir));
  });

  test.afterAll(({}, testInfo) => {
    // The set as enumerated goes on the page too, so a malformed truth.json shows whatever `--grep` this run used.
    const { file, rows, unreadable } = writeGallery(walkOut(testInfo.project.outputDir), setSummary(SET));
    if (SET.errors.length > 0) console.log(`synthetic walk: THE SET IS MALFORMED — ${SET.errors.join(' · ')}`);
    console.log(`synthetic walk: gallery of ${rows} row${rows === 1 ? '' : 's'}${unreadable === 0 ? '' : ` (${unreadable} record(s) unreadable, named on the page)`} at ${file}`
      + ' — the next run into the same --output folder empties it: copy it first, or give that run a new --output folder');
  });

  test(`the synthetic set is on disk, well-formed, and at least sir's ${MIN_KINDS} kinds`, () => {
    const { undeclared } = setSummary(SET);
    console.log(
      `synthetic walk: ${SET.rows.length} rows (one per script file) from ${SET.kinds.length} scripts with a truth.json`
      + ` · not script folders, not walked: ${SET.notScripts.join(', ') || 'none'}`
      + ` · on disk but not in truth.json formats: ${undeclared.join(', ') || 'none'}`,
    );
    expect(SET.errors, 'the synthetic set is malformed — check.mts refuses the same').toEqual([]);
    expect(SET.kinds.length, `sir asked for at least ${MIN_KINDS} kinds of script`).toBeGreaterThanOrEqual(MIN_KINDS);
    expect(SET.rows.length, 'no script file found — every row below would be vacuous').toBeGreaterThanOrEqual(SET.kinds.length);
  });

  for (const row of SET.rows) {
    test(rowTitle(row), async ({ page, context }) => {
      // Every scene is walked at three widths, so the budget grows with the script: 54 scenes get 570 s.
      test.setTimeout(300_000 + 5_000 * (row.truth?.scenes.length ?? 60));
      await walkRow(page, context, row);
    });
  }
});

async function walkRow(page: Page, context: BrowserContext, row: SyntheticRow): Promise<void> {
  const rec = newRecord(row);
  current = rec;
  if (row.problem !== null) {
    // A MALFORMED SET FAILS ITS OWN ROWS — each file of a folder whose truth.json is malformed, and each
    // format a truth declares and the disk lacks — so a `--grep` on the folder still shows it red.
    throw new Error(`the synthetic set is malformed here, so this row was not walked: ${row.problem}`);
  }
  const truth = row.truth;
  if (truth === null) rec.reductions.push('no truth.json in this folder, so nothing was compared with a truth');
  const w = watch(page);
  const org = await seedOrg(`syn-${row.id}-${row.ext}`.slice(0, 48));
  await useSession(context, org);
  await page.setViewportSize({ width: 1440, height: 900 });
  // The scene's reading view, "Full script & breakdown" (sir's ss-14), is the panel this walk reads.
  await page.goto('/scene?view=script');
  await expect(page.getByTestId('scene-studio')).toHaveAttribute('data-hydrated', 'true', { timeout: 30_000 });
  await expect(page.getByTestId('empty'), 'a fresh production starts empty').toBeVisible();

  // ── THE PICKER DECIDES WHAT IS OFFERED ──
  const input = page.getByTestId('file-input');
  await expect(input).toHaveAttribute('accept', /./);
  const accept = await input.getAttribute('accept') ?? '';
  if (!offeredBy(accept, row.ext)) {
    expect(row.declared, `truth.json declares .${row.ext} and the picker no longer offers it (accept="${accept}") — a regression`).toBe(false);
    const why = `the picker accepts "${accept}", so script.${row.ext} was not uploaded; this row runs once the build accepts .${row.ext}`;
    console.log(`NOT OFFERED  ${rowTitle(row)}: ${why}`);
    test.info().annotations.push({ type: 'not offered', description: why });
    rec.reductions.push(why);
    await shoot(page, rec, 'not-offered', '1440 · the picker, which does not offer this format');
    expectNoProblems(w);
    rec.status = 'not offered';
    return;
  }

  // ── UPLOAD, AS A PERSON DOES ──
  w.where = '@1440px upload';
  const up = await uploadThroughPicker(page, row.file, truth?.password ?? null);
  rec.uploadMs = up.ms;
  const final = up.posts[up.posts.length - 1];
  if (final === undefined) {
    // The presign or the storage PUT failed before the parse was asked for. Say which, from the panel.
    const code = await page.getByTestId('parse-error').getAttribute('data-code', { timeout: 1_000 }).catch(() => null);
    throw new Error(`the upload never reached POST /api/scripts; the page shows ${code ?? 'no refusal panel'} (phases ${up.phases.join(' → ')})`);
  }
  expect(final.status, `POST /api/scripts answered ${final.status}: ${JSON.stringify(final.body).slice(0, 300)}`).toBeLessThan(500);
  expect(up.phases[0], 'the upload starts from the empty page').toBe('empty');
  const settled = up.phases[up.phases.length - 1];
  // One POST is one upload: the page passes through no `ready` and no `error` before it settles.
  // (A locked PDF answered with its password is two, and its first answer is a designed `error`.)
  if (up.posts.length === 1) {
    expect(up.phases.slice(0, -1), `phases ${up.phases.join(' → ')}: a flash of ready, or an error before the end`)
      .toEqual(up.phases.slice(0, -1).filter((p) => p !== 'ready' && p !== 'error'));
  }

  // A REFUSAL IS GRADED ON THE FIRST ANSWER, as the checker grades it: a locked PDF is refused, and its
  // parse with the truth's password is graded as usual. So when the password was typed, the first
  // answer is compared with the truth's refusal here, and the second answer is the one walked below.
  const firstAnswer = up.posts[0];
  const firstCode = firstAnswer !== undefined && firstAnswer.status >= 400 && typeof firstAnswer.body['error'] === 'string'
    ? firstAnswer.body['error'] : null;
  if (truth !== null && up.passwordTyped && truth.refusal !== firstCode) {
    rec.findings.push(truth.refusal === null
      ? `the truth expects it to open without a password; the API asked for one (${firstCode ?? 'no code'})`
      : `the truth expects a first refusal with ${truth.refusal}; the API asked for the password with ${firstCode ?? 'no code'}`);
  }

  // ── A REFUSAL ──
  if (final.status >= 400) {
    const code = typeof final.body['error'] === 'string' ? final.body['error'] : '';
    // Only the PARSER refusing the document is a refusal to record. A plan limit or a storage fault
    // answered 4xx would otherwise pass here as "refused", which is a green for a run that read nothing.
    expect(PARSE_ERROR_CODES as readonly string[], `POST /api/scripts answered ${final.status} with a code that is not the parser's: ${JSON.stringify(final.body).slice(0, 300)}`)
      .toContain(code);
    expect(settled, `the API refused (${final.status} ${code}) and the page must say so`).toBe('error');
    await expect(page.getByTestId('parse-error'), 'the refusal panel names the code the API sent').toHaveAttribute('data-code', code);
    await expect(page.getByTestId('error-headline')).not.toHaveText('');
    rec.refusal = `refused ${final.status} ${code}`;
    if (truth !== null && up.passwordTyped) {
      rec.findings.push(`the truth's password was typed after ${firstCode ?? 'no code'}, and the API still refused, with ${code}`);
    } else if (truth !== null && truth.refusal !== code) {
      rec.findings.push(truth.refusal === null
        ? `the truth expects ${truth.scenes.length} scenes and the upload was refused with ${code}`
        : `the truth expects a refusal with ${truth.refusal}; the API refused with ${code}`);
    }
    for (const width of WIDTHS) {
      w.where = `@${width}px refused`;
      if (width !== 1440) {
        await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
        await page.goto('/scene?view=script');
        const again = await uploadThroughPicker(page, row.file, truth?.password ?? null);
        expect(again.posts[again.posts.length - 1]?.status, `@${width}px: the same file is refused the same way`).toBe(final.status);
        await expect(page.getByTestId('parse-error')).toHaveAttribute('data-code', code);
      }
      await expectNothingCutOff(page, w.where, width);
      await shoot(page, rec, String(width), `${width} · the refusal`);
      expectNoProblems(w);
    }
    rec.reductions.push('refused, so there were no scenes to walk and no character to open');
    console.log(`${rowTitle(row)}: refused ${code}; ${w.designed} designed 4xx let through`);
    return;
  }

  // ── PARSED: THE PAGE AGREES WITH THE PARSER ──
  expect(settled, `the API parsed it (${final.status}) and the page did not reach ready`).toBe('ready');
  await expectBreakdown(page, 90_000);
  const scriptId = final.body['scriptId'];
  const parser = final.body['sceneCount'];
  expect(typeof scriptId, 'the POST answered without a scriptId').toBe('string');
  expect(typeof parser, 'the POST answered without a sceneCount').toBe('number');
  if (typeof scriptId !== 'string' || typeof parser !== 'number') return;
  expect(final.body['duplicateOf'], 'a fresh studio answered with an existing script — the fixture is not fresh').toBeUndefined();
  rec.parser = parser;
  const listing = await listScenes(page, scriptId);
  expect(listing.length, 'the API lists as many scenes as it said it parsed').toBe(parser);
  expect(listing.map((s) => s.index), 'scene positions are 0..n-1 in order, so no two scenes share a #label')
    .toEqual(listing.map((_, i) => i));
  const toShoot = listing.filter((s) => !s.omitted).length;
  const warnings = Array.isArray(final.body['warnings']) ? final.body['warnings'].map(asRecord) : [];
  const wantCodes = [...new Set(warnings
    .filter((x) => x['severity'] !== 'info')
    .map((x) => (typeof x['code'] === 'string' ? x['code'] : '')))].sort();

  // Parsed at the first answer, where the truth expects a refusal. With a password in the truth this is
  // the API no longer asking for it — the same words would otherwise also describe a correct unlock.
  if (truth !== null && truth.refusal !== null && !up.passwordTyped) {
    rec.findings.push(`the truth expects a refusal with ${truth.refusal}; the API parsed it into ${parser} scenes`
      + `${truth.password === null ? '' : ' without asking for the password'}`);
  }

  let screen = 0;
  for (const width of WIDTHS) {
    // 1440 IS THE PAGE THE UPLOAD LEFT, NOT RELOADED: the browser's own load of the new draft
    // (SceneStudio's loadScript, every page of the listing and the script's detail), a different
    // path from a reload's server render, and one that has shown the wrong scenes twice — every
    // draft's at once, then only the first 200. 1024 and 390 load the draft by its id, as a link or a
    // reload would. So each path is compared with the parser, scene by scene, and photographed.
    const afterUpload = width === 1440;
    const how = afterUpload ? 'right after upload' : 'reloaded';
    w.where = `@${width}px ${how}`;
    if (!afterUpload) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      await page.goto(`/scene?script=${encodeURIComponent(scriptId)}&view=script`);
      await expectBreakdown(page, 60_000);
    }
    if (width === 1440) {
      // For the gallery only: the number the sheet shows, so a disagreement below is drawn with both numbers.
      const shown = /^(\d+)/.exec((await page.getByTestId('scene-count').innerText()).trim());
      rec.screen = shown?.[1] === undefined ? null : Number(shown[1]);
    }

    // The count, in every place the page says it.
    const scenesWord = parser === 1 ? 'scene' : 'scenes';
    await expect(page.getByTestId('scene-count'), `${w.where}: the sheet's count`).toHaveText(`${parser} ${scenesWord}`);
    await expect(page.getByTestId('scene-count-added')).toHaveCount(0);
    if (parser === 0) {
      // No scene, no strip: the sheet says so in its own panel instead (SceneStudio's `no-scenes`).
      await expect(page.getByTestId('no-scenes'), `${w.where}: the empty sheet says it found no scene`).toBeVisible();
      await expect(page.getByTestId('scene-strip'), `${w.where}: no scenes, so no strip`).toHaveCount(0);
    } else {
      await expect(page.getByTestId('scene-strip'), `${w.where}: the strip's total`).toHaveAttribute('data-total', String(parser));
    }
    await expect(page.getByTestId('profile-strip'), `${w.where}: the format strip's count`).toContainText(`· ${parser} ${scenesWord} ·`);
    const stats = page.locator(`[data-testid="ss-stats"][data-script=${JSON.stringify(scriptId)}][data-state="read"]`);
    await expect(stats, `${w.where}: the head's figures are this draft's`).toBeAttached();
    // The head counts the scenes there are to shoot, so an OMITTED placeholder is not one of them
    // (lib/scene-hero.ts); the sheet counts every card, omitted ones included.
    await expect(stats.getByTestId('ss-stat-scenes'), `${w.where}: the head's scene figure, omitted scenes left out`)
      .toHaveText(new RegExp(`^\\s*${toShoot}\\s*scenes\\s*$`));
    if (width === 1440 && toShoot !== parser) {
      rec.findings.push(`the head says ${toShoot} scenes and the sheet ${parser}: the head leaves out the ${parser - toShoot} omitted, the sheet counts them`);
    }
    await expect(page.getByTestId('no-scene-numbers'), `${w.where}: "no scene numbers" is said exactly when labels are our count`)
      .toHaveCount(listing.length > 0 && !listing.some((s) => s.displayNumber !== null) ? 1 : 0);

    // The warnings the parser raised, and only those.
    const groups = page.getByTestId('warning-strip').locator('[data-warning-code]');
    await expect(groups, `${w.where}: one warning group per code the parser raised (${wantCodes.join(', ') || 'none'})`).toHaveCount(wantCodes.length);
    const shownCodes = (await groups.evaluateAll((els) => els.map((e) => e.getAttribute('data-warning-code') ?? ''))).sort();
    expect(shownCodes, `${w.where}: the warning codes on screen are the parser's`).toEqual(wantCodes);
    if (width === 1440) {
      rec.warnings = shownCodes;
      // RECORDED: a warning the page has no words of its own for shows the parser's raw message,
      // which can contradict the screen ("returned as one scene" above "0 scenes").
      for (const code of wantCodes) {
        const raw = warnings.find((x) => x['code'] === code && typeof x['message'] === 'string')?.['message'];
        const text = await page.getByTestId('warning-strip').locator(`[data-warning-code=${JSON.stringify(code)}]`).innerText();
        if (typeof raw === 'string' && raw !== '' && text.includes(raw)) {
          rec.findings.push(`warning ${code} is shown in the parser's own words, with no copy of the page's: "${raw.slice(0, 120)}"`);
        }
      }
      // The strip's own line (format, confidence, counts), not the "Wrong format?" menu below it.
      rec.readAs = (await page.getByTestId('profile-strip').evaluate((el) => Array.from(el.querySelectorAll('.profile-strip__main > span'))
        .map((s) => s.textContent ?? '').join(' '))).replace(/\s+/g, ' ').trim().slice(0, 160);
      if (truth !== null && !truth.screenplay) {
        // NOT A SCREENPLAY, SAID SO. A document the parser does not claim to read, shown with no
        // warning at all, is presented as a confident breakdown.
        claimCheck(rec, shownCodes.length === 0, 'the page carries no warning, so it reads as a confident breakdown');
      }
    }

    await expectNothingCutOff(page, w.where, width);
    if (listing.length === 0) {
      await expect(page.getByTestId('scene-card'), `${w.where}: no scenes, so no cards`).toHaveCount(0);
      await expect(page.getByTestId('scene-panel'), `${w.where}: no scenes, so no panel`).toHaveCount(0);
      await shoot(page, rec, String(width), `${width} · ${how}, 0 scenes`);
      await expect(page.getByTestId('page-error'), `${w.where}: no failure notice`).toHaveCount(0);
      if (width === 1440) {
        rec.reductions.push('the parser returned 0 scenes: no panel to open and no character page');
        rec.screen = 0;
        if (truth !== null) rec.findings.push(...compareToTruth(truth, []));
      }
      screen = 0;
    } else {
      // The first scene's panel, opened by its card.
      const first = listing[0];
      if (first === undefined) return;
      await openFirstScene(page, first.id);
      await expect(page.getByTestId('panel-script'), `${w.where}: the first scene's panel shows its script`).toBeVisible();
      await expectNothingCutOff(page, `${w.where} with the first scene open`, width);
      await shoot(page, rec, String(width), `${width} · ${how}, contact sheet, first scene open`);

      const walked = await walkEveryScene(page, listing, width);
      screen = walked.seen.length;
      if (width === 1440) rec.screen = screen;
      if (width === 1440 && truth !== null) {
        rec.findings.push(...compareToTruth(truth, walked.seen));
        if (!truth.screenplay) {
          const invented = inventedCast(truth.characters, walked.seen.flatMap((s) => s.cues));
          claimCheck(rec, invented.length > 0,
            `read as ${invented.length} speaker${invented.length === 1 ? '' : 's'} the document never names as a person: ${invented.slice(0, 8).join(' | ')}${invented.length > 8 ? ' …' : ''}`);
        }
      }
      await expect(page.getByTestId('page-error'), `${w.where}: no failure notice`).toHaveCount(0);
      await expect(page.getByTestId('story-day-unavailable'), `${w.where}: story-day corrections were read`).toHaveCount(0);
      await expect(page.getByTestId('tags-unavailable'), `${w.where}: tags were read`).toHaveCount(0);
      expectNoProblems(w);

      if (walked.characterAt === null) {
        if (width === 1440) rec.reductions.push('no cue carries a name key (nobody speaks, or no cue reads as a name), so no character page was opened');
      } else {
        w.where = `@${width}px character page`;
        await openCharacter(page, listing, walked.characterAt, width);
        await expectNothingCutOff(page, w.where, width);
        await shoot(page, rec, `${width}-character`, `${width} · ${walked.characterAt.key}'s script`);
        expectNoProblems(w);
      }
    }

    if (width === 1440) {
      // The draft's other views, reached by their tabs.
      for (const view of VIEWS) {
        w.where = `@1440px ${view.tab} view`;
        await page.goto(`/scene?script=${encodeURIComponent(scriptId)}`);
        await expectBreakdown(page, 60_000);
        const tab = page.locator(`[data-testid="scene-tab"][data-tab="${view.tab}"]`);
        await expect(tab, `the ${view.tab} tab`).toBeVisible();
        await tab.click();
        await page.waitForURL((u) => u.pathname === view.path && u.searchParams.get('script') === scriptId, { timeout: 30_000 });
        await pageReady(page);
        await expect(page.locator(`[data-testid="scene-tab"][data-tab="${view.tab}"]`), `the ${view.tab} tab is the current one`)
          .toHaveAttribute('aria-current', 'page');
        await expect(page.getByText('Application error'), `the ${view.tab} view did not crash`).toHaveCount(0);
        // Hydrated is not loaded: a panel that fetches on mount (the palettes) still says Loading…, and a picture or an
        // overflow measure taken then is of a page nobody is left looking at. One that never loads fails here, named.
        await expect(page.locator('main#main').getByText('Loading…', { exact: true }), `the ${view.tab} view finished loading`)
          .toHaveCount(0, { timeout: 30_000 });
        await expectNothingCutOff(page, w.where, 1440);
        await shoot(page, rec, `1440-${view.tab}`, `1440 · ${view.tab} view`);
        expectNoProblems(w);
      }
    }
    // EVERY WIDTH ENDS HERE, whichever branch it took. A page with 0 scenes has no walk and no
    // character page, so at 1024 and 390 nothing else would ever read what it threw or failed to load.
    expectNoProblems(w);
  }
  rec.screen = screen;
  if (truth !== null && truth.screenplay && parser !== truth.scenes.length) {
    console.log(`RECORDED     ${rowTitle(row)}: the truth has ${truth.scenes.length} scenes, the parser ${parser} — check.mts ${row.id} --diffs 20`);
  }
  console.log(`${rowTitle(row)}: truth ${truth?.scenes.length ?? '—'} · parser ${parser} · screen ${screen} · ${rec.findings.length} recorded difference(s) · ${w.designed} designed 4xx let through · upload ${(up.ms / 1000).toFixed(1)} s${up.passwordTyped ? ` · unlocked with the truth's password after ${firstCode ?? 'no code'}` : ''}`);
}
