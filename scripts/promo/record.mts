/**
 * RECORD THE PROMO TOURS: a robot uses the real app on camera, with titles and
 * captions, and writes a wide or a phone-shaped video of each tour.
 *
 *   pnpm exec tsx scripts/promo/record.mts --check
 *   PROMO_EMAIL=… PROMO_PASSWORD=… pnpm exec tsx scripts/promo/record.mts \
 *     --tour scene-studio --format landscape --base-url http://localhost:3000
 *
 * WHY THIS AND NOT A VIDEO MODEL. No text-to-video model runs on an 8 GB Mac
 * with no graphics card, and none could show this product anyway. This films
 * the product itself, so every frame is true. See docs/promo-videos.md.
 *
 * HOW. Playwright (already installed for the e2e suite, loaded from apps/web)
 * records the page with `page.screencast` (Playwright 1.59+): VP8 WebM, 25 fps,
 * no sound. Title cards, captions and highlights are drawn by
 * `screencast.showOverlay` in Playwright's own layer above the page, so the app
 * is not changed to be filmed. No system ffmpeg is needed to record; an MP4 for
 * Instagram or LinkedIn is a separate step (publish.mts).
 *
 * WHAT IT REFUSES, before anything is filmed:
 *   - a tour that breaks a rule (validate.ts): positions, invented numbers, a
 *     model credited with the parser's work, path tricks;
 *   - an output folder inside the repository (videos never enter the tree);
 *   - a remote site without --allow-remote, or over http;
 *   - a tour whose requirements are not met (e.g. Scene Studio not empty);
 *   - a run asking for both formats of a tour that leaves a sample behind
 *     (scene-studio, moodboard): the second take could only be refused, so
 *     the other format is recorded on a second fresh promo account;
 *   - a first frame smaller than the video, which Playwright would pad grey.
 *
 * WHAT IT KEEPS when a take fails: the partial video as .failed.webm, a
 * screenshot, and the error in .failed.json. Read those before re-running —
 * the next run cannot recover them.
 *
 * Credentials come from PROMO_EMAIL and PROMO_PASSWORD (checked by name, never
 * printed), or from --storage-state, a signed-in Playwright state file kept
 * outside the repository. Use a dedicated promo account: a tour adds a sample
 * script, a sample book and a sample board to whoever is signed in.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import type { Browser, Locator, Page } from '@playwright/test';

import { fabricCard, garmentCard, hex, moodTile, patternCard, type Look } from '../demo-art.mts';

import { bookPdf } from './book.ts';
import { FORMATS, LIMITS, type Size, type VideoFormat } from './formats.ts';
import { baseUrlProblem, frameProblem, jpegSize, outputDirProblem, redact, videoBaseName } from './guards.ts';
import { captionHtml, endCardHtml, highlightHtml, titleCardHtml, type Box } from './overlay.ts';
import { describe, elementCss, fill, type Vars } from './select.ts';
import { PAGE_READY, PROMO_ROLE, SIGN_IN } from './signin.ts';
import { storyboard } from './storyboard.ts';
import { CueClock, srt, type Manifest, type Mark } from './timeline.ts';
import {
  DEFAULT_RUN_FORMAT, FORMAT_IDS, answerMismatch, fileNameOf, stepsFor, takesFor,
  type ArtLook, type ArtSpec, type FileSpec, type FormatId, type Requirement, type Step, type Target, type Tour,
} from './tour.ts';
import { TOURS, tourById } from './tours/index.ts';
import { DWELL_MS, SCROLL_MS, TYPE_DELAY_MS, plannedMs, readMs, runProblems, validateTour } from './validate.ts';

type Playwright = typeof import('@playwright/test');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURES = path.join(ROOT, 'scripts/promo/fixtures');
/** After a requirement's content has loaded, how long an `absent` target must stay absent. */
const SETTLE_MS = 1500;
const FIRST_FRAME_MS = 10_000;
const MIN_PLAYWRIGHT: readonly [number, number] = [1, 59];

const USAGE = `Record the promo tours against a running copy of the app.

  pnpm exec tsx scripts/promo/record.mts [options]

  --tour <id|all>        ${TOURS.map((t) => t.id).join(', ')} (default: all)
  --format <f>           reel, landscape or both (default: ${DEFAULT_RUN_FORMAT}). A tour that leaves a
                         sample behind (${TOURS.filter((t) => t.leavesBehind !== null).map((t) => t.id).join(', ')}) is filmed in one
                         format per run; its other format needs a second fresh promo account
  --base-url <origin>    the running app (default: http://localhost:3000)
  --out <folder>         where videos go, outside the repository (default: ~/costume-promo-videos)
  --site <text>          a line for the end card, e.g. the site's address
  --storage-state <file> sign in from a saved Playwright state instead of PROMO_EMAIL / PROMO_PASSWORD
  --allow-remote         allow a base URL that is not this machine (https only)
  --headed               show the browser while recording
  --cursor               draw Playwright's pointer on clicks (it also names each action; check the look)
  --check                validate the tours and stop; opens no browser
  --storyboard           print every word each video will show, in order, and stop; opens no browser
  --help                 this text

Environment: PROMO_EMAIL and PROMO_PASSWORD, a dedicated promo account. Never printed.`;

interface Options {
  readonly tours: readonly Tour[];
  readonly formats: readonly FormatId[];
  readonly baseUrl: string;
  readonly out: string;
  readonly site: string | undefined;
  readonly storageState: string | undefined;
  readonly allowRemote: boolean;
  readonly headed: boolean;
  readonly cursor: boolean;
  readonly check: boolean;
  readonly storyboard: boolean;
}

/** The options, or the reason they cannot be read. */
export function parseArgs(argv: readonly string[]): Options | string {
  let tour = 'all';
  let format: string = DEFAULT_RUN_FORMAT;
  let baseUrl = 'http://localhost:3000';
  let out = path.join(os.homedir(), 'costume-promo-videos');
  let site: string | undefined;
  let storageState: string | undefined;
  let allowRemote = false;
  let headed = false;
  let cursor = false;
  let check = false;
  let storyboardOnly = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = (): string => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      i += 1;
      return v;
    };
    try {
      switch (arg) {
        case '--tour': tour = value(); break;
        case '--format': format = value(); break;
        case '--base-url': baseUrl = value().replace(/\/+$/, ''); break;
        case '--out': out = value(); break;
        case '--site': site = value(); break;
        case '--storage-state': storageState = value(); break;
        case '--allow-remote': allowRemote = true; break;
        case '--headed': headed = true; break;
        case '--cursor': cursor = true; break;
        case '--check': check = true; break;
        case '--storyboard': storyboardOnly = true; break;
        default: return `unknown option ${arg ?? ''}`;
      }
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }
  const chosen = tour === 'all' ? [...TOURS] : tour.split(',').map((id) => tourById(id.trim()));
  const missing = tour === 'all' ? [] : tour.split(',').filter((id) => tourById(id.trim()) === undefined);
  if (missing.length > 0) return `no tour called ${missing.join(', ')} (known: ${TOURS.map((t) => t.id).join(', ')})`;
  const formats: FormatId[] = format === 'both' ? [...FORMAT_IDS] : FORMAT_IDS.filter((f) => f === format);
  if (formats.length === 0) return `--format is reel, landscape or both, not ${format}`;
  return {
    tours: chosen.filter((t): t is Tour => t !== undefined),
    formats, baseUrl: `${baseUrl}/`.replace(/\/+$/, '/'), out: path.resolve(out.replace(/^~(?=$|\/)/, os.homedir())),
    site, storageState: storageState === undefined ? undefined : path.resolve(storageState.replace(/^~(?=$|\/)/, os.homedir())),
    allowRemote, headed, cursor, check, storyboard: storyboardOnly,
  };
}

/* ── small tools ── */

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, Math.max(0, ms)); });

/** Polls until `ok` holds, or throws naming what it waited for. Each read is one-shot; the loop is the retry. */
async function waitUntil(ok: () => Promise<boolean>, timeoutMs: number, what: string): Promise<void> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    if (await ok()) return;
    if (Date.now() >= until) throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await sleep(250);
  }
}

/** A path as it really is on disk, symlinks resolved, for the part of it that exists. */
function realpathNearest(p: string): string {
  let at = path.resolve(p);
  const rest: string[] = [];
  while (!existsSync(at)) {
    const up = path.dirname(at);
    if (up === at) break;
    rest.unshift(path.basename(at));
    at = up;
  }
  return path.join(existsSync(at) ? realpathSync(at) : at, ...rest);
}

type Scope = Pick<Page, 'locator' | 'getByRole' | 'getByLabel'>;

/** A Playwright locator for a target. Strict mode stays on: two matches is an error, never a choice. */
function locate(root: Scope, t: Target, vars: Vars = new Map()): Locator {
  const scope: Scope = t.within === undefined ? root : locate(root, t.within, vars);
  switch (t.by) {
    case 'element':
      return t.hasText === undefined
        ? scope.locator(elementCss(t, vars))
        : scope.locator(elementCss(t, vars), { hasText: fill(t.hasText, vars) });
    case 'role':
      return scope.getByRole(t.role, { name: t.name, exact: true });
    case 'label':
      return scope.getByLabel(t.label, { exact: true });
  }
}

function playwrightVersion(require: NodeRequire): string {
  const entry = require.resolve('@playwright/test');
  let dir = path.dirname(entry);
  while (!existsSync(path.join(dir, 'package.json')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

function atLeast(version: string, [major, minor]: readonly [number, number]): boolean {
  const [a = 0, b = 0] = version.split('.').map((n) => Number.parseInt(n, 10));
  return a > major || (a === major && b >= minor);
}

function gitSha(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

/* ── files a tour uploads ── */

const MIME: Readonly<Record<string, string>> = {
  '.pdf': 'application/pdf', '.fdx': 'application/xml', '.fountain': 'text/plain', '.txt': 'text/plain',
};

const look = (l: ArtLook): Look => ({
  garment: l.garment, cloth: hex(l.cloth),
  ...(l.trim === undefined ? {} : { trim: hex(l.trim) }),
  ...(l.weave === undefined ? {} : { weave: l.weave }),
});

function draw(a: ArtSpec): Buffer {
  switch (a.draw) {
    case 'garmentCard': return garmentCard(look(a.look));
    case 'fabricCard': return fabricCard(hex(a.cloth), a.weave);
    case 'patternCard': return patternCard(hex(a.ground), hex(a.ink), a.motif);
    case 'moodTile': return moodTile(a.palette.map(hex), look(a.look));
  }
}

function payload(file: FileSpec): { name: string; mimeType: string; buffer: Buffer } {
  switch (file.kind) {
    case 'fixture': {
      const p = path.join(FIXTURES, file.name);
      // The validator already refuses path tricks; this is the second lock on the same door.
      if (path.dirname(p) !== FIXTURES) throw new Error(`${file.name} is not a file in scripts/promo/fixtures`);
      return { name: file.name, mimeType: MIME[path.extname(file.name)] ?? 'application/octet-stream', buffer: readFileSync(p) };
    }
    case 'book':
      return { name: file.fileName, mimeType: 'application/pdf', buffer: Buffer.from(bookPdf(file.pages)) };
    case 'art':
      return { name: file.fileName, mimeType: 'image/png', buffer: draw(file.art) };
  }
}

/* ── signing in and getting ready (never filmed) ── */

async function pageReady(page: Page): Promise<void> {
  await locate(page, PAGE_READY.loading).waitFor({ state: 'detached', timeout: 30_000 });
  await locate(page, PAGE_READY.hydrated).waitFor({ state: 'visible', timeout: 30_000 });
}

async function signIn(page: Page, start: string, email: string, password: string): Promise<void> {
  await page.goto(SIGN_IN.path(start));
  await locate(page, SIGN_IN.rolesReady).waitFor({ state: 'visible', timeout: 30_000 });
  await locate(page, SIGN_IN.role(PROMO_ROLE)).click();
  await locate(page, SIGN_IN.form).waitFor({ state: 'visible' });
  await locate(page, SIGN_IN.email).fill(email);
  await locate(page, SIGN_IN.password).fill(password);
  await locate(page, SIGN_IN.submit).click();
  // Whichever comes first: the page behind the form, or the form's own refusal. The loser is caught, never left to reject.
  const landed = page.waitForURL((u) => u.pathname === start, { timeout: 30_000 }).then(() => 'landed' as const, () => 'timeout' as const);
  const refused = locate(page, SIGN_IN.error).waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'refused' as const, () => 'timeout' as const);
  const outcome = await Promise.race([landed, refused]);
  if (outcome === 'refused') {
    const said = await locate(page, SIGN_IN.error).textContent().catch(() => null);
    throw new Error(`the sign-in was refused for ${redact(email)}: ${said ?? 'no message'}`);
  }
  if (outcome === 'timeout') throw new Error(`signing in did not reach ${start} within 30 s`);
  await locate(page, SIGN_IN.noSession).waitFor({ state: 'detached', timeout: 20_000 });
}

class RequirementNotMet extends Error {}

async function requirement(page: Page, r: Requirement): Promise<void> {
  if (r.kind === 'answer') {
    // page.request carries the context's cookies and base URL: this is the signed-in person asking.
    let body: unknown;
    try {
      const res = await page.request.get(r.path, { timeout: r.timeoutMs, maxRedirects: 0 });
      if (!res.ok()) throw new RequirementNotMet(`${r.why} (${r.path} answered HTTP ${res.status()})`);
      body = await res.json();
    } catch (e) {
      if (e instanceof RequirementNotMet) throw e;
      throw new RequirementNotMet(`${r.why} (${r.path} could not be read: ${e instanceof Error ? e.message : String(e)})`);
    }
    const wrong = answerMismatch(body, r.expect);
    if (wrong !== null) throw new RequirementNotMet(`${r.why} (${r.path}: ${wrong})`);
    return;
  }
  const target = locate(page, r.target);
  if (r.kind === 'present') {
    try {
      await target.waitFor({ state: r.state, timeout: r.timeoutMs });
    } catch {
      throw new RequirementNotMet(r.why);
    }
    return;
  }
  const loaded = r.once.map((t) => locate(page, t)).reduce((a, b) => a.or(b));
  await waitUntil(async () => (await loaded.count()) > 0, r.timeoutMs, `the page to load (${r.once.map(describe).join(' or ')})`);
  const until = Date.now() + SETTLE_MS;
  while (Date.now() < until) {
    if ((await target.count()) > 0) throw new RequirementNotMet(r.why);
    await sleep(250);
  }
}

/* ── the stage: what is on screen while filming ── */

interface Disposable { dispose(): Promise<void> }

class Stage {
  private caption: Disposable | null = null;
  private holdUntil = 0;
  readonly marks: Mark[] = [];

  constructor(
    private readonly page: Page,
    private readonly format: VideoFormat,
    readonly cues: CueClock,
    private readonly now: () => number,
  ) {}

  /** A caption stays up long enough to read before anything replaces it. */
  private async hold(): Promise<void> {
    await sleep(this.holdUntil - Date.now());
  }

  async clear(): Promise<void> {
    await this.hold();
    const c = this.caption;
    this.caption = null;
    if (c !== null) await c.dispose();
    this.cues.end();
  }

  async showCaption(text: string): Promise<void> {
    await this.clear();
    this.caption = await this.page.screencast.showOverlay(captionHtml(this.format, text));
    this.cues.start('caption', text);
    this.holdUntil = Date.now() + readMs(text);
  }

  async card(title: string, subtitle: string | undefined, ms: number): Promise<void> {
    await this.clear();
    this.cues.start('card', title);
    await this.page.screencast.showOverlay(titleCardHtml(this.format, title, subtitle), { duration: ms });
    this.cues.end();
  }

  async highlight(box: Box, label: string | undefined, ms: number): Promise<void> {
    const startMs = this.now();
    await this.page.screencast.showOverlay(highlightHtml(this.format, box, label), { duration: ms });
    this.marks.push({ label: label ?? null, startMs, endMs: this.now() });
  }

  async end(title: string, tagline: string, site: string | undefined, ms: number): Promise<void> {
    await this.clear();
    this.cues.start('end', title);
    await this.page.screencast.showOverlay(endCardHtml(this.format, title, tagline, site), { duration: ms });
    this.cues.end();
  }
}

/** One step. `stage` is null outside filming, where the validator has already refused anything that draws. */
async function act(page: Page, step: Step, vars: Map<string, string>, stage: Stage | null): Promise<void> {
  const at = (t: Target): Locator => locate(page, t, vars);
  const dwell = (): Promise<void> => sleep(stage === null ? 0 : DWELL_MS);
  const draws = (): Stage => {
    if (stage === null) throw new Error(`a ${step.kind} step outside filming`);
    return stage;
  };
  switch (step.kind) {
    case 'card': await draws().card(step.title, step.subtitle, step.ms); return;
    case 'caption': await draws().showCaption(step.text); return;
    case 'clearCaption': await draws().clear(); return;
    case 'goto': await page.goto(step.path); await pageReady(page); return;
    case 'waitFor': await at(step.target).waitFor({ state: step.state, timeout: step.timeoutMs }); return;
    case 'waitCount': {
      const l = at(step.target);
      await waitUntil(async () => (await l.count()) === step.count, step.timeoutMs, `${step.count} × ${describe(step.target)}`);
      return;
    }
    case 'click': await at(step.target).click(); await dwell(); return;
    case 'type': await at(step.target).pressSequentially(step.text, { delay: stage === null ? 0 : TYPE_DELAY_MS }); await dwell(); return;
    case 'press': await at(step.target).press(step.key); await dwell(); return;
    case 'select': await at(step.target).selectOption({ label: step.label }); await dwell(); return;
    case 'upload': await at(step.target).setInputFiles(payload(step.file)); await dwell(); return;
    case 'scrollTo':
      await at(step.target).evaluate((el, block) => { el.scrollIntoView({ behavior: 'smooth', block }); }, step.block);
      await sleep(stage === null ? 300 : SCROLL_MS);
      return;
    case 'scrollBy':
      await page.evaluate((px) => { window.scrollBy({ top: px, behavior: 'smooth' }); }, step.px);
      await sleep(stage === null ? 300 : SCROLL_MS);
      return;
    case 'highlight': {
      const l = at(step.target);
      await l.waitFor({ state: 'visible' });
      const box = await l.boundingBox();
      if (box === null) throw new Error(`${describe(step.target)} has no box on screen to highlight`);
      await draws().highlight(box, step.label, step.ms);
      return;
    }
    case 'pause': await sleep(step.ms); return;
    case 'remember': {
      const l = at(step.target);
      await l.waitFor({ state: 'attached' });
      const value = await l.getAttribute(step.attribute);
      if (value === null || value === '') throw new Error(`${describe(step.target)} has no ${step.attribute} to remember`);
      vars.set(step.as, value);
      return;
    }
  }
}

/* ── one take ── */

interface Take {
  readonly tour: string;
  readonly format: FormatId;
  readonly ok: boolean;
  readonly video: string | null;
  readonly durationMs: number | null;
  readonly message: string;
  readonly cleanupFailures: number;
}

interface Credentials { readonly email: string; readonly password: string }

async function record(
  browser: Browser, tour: Tour, format: FormatId, opts: Options, credentials: Credentials | null, version: string,
): Promise<Take> {
  const f = FORMATS[format];
  const context = await browser.newContext({
    baseURL: opts.baseUrl,
    viewport: f.viewport,
    deviceScaleFactor: f.deviceScaleFactor,
    isMobile: f.isMobile,
    hasTouch: f.hasTouch,
    reducedMotion: 'no-preference',
    colorScheme: 'light',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    ...(opts.storageState === undefined ? {} : { storageState: opts.storageState }),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const base = videoBaseName(tour.id, format, new Date());
  const file = (suffix: string): string => path.join(opts.out, `${base}${suffix}`);
  const vars = new Map<string, string>();
  const cleanupFailures: string[] = [];
  let filming = false;
  let ready = false;
  let firstFrame: Size | null = null;
  let frames = 0;
  let t0 = 0;
  let clockSource: Manifest['clock'] = 'first-frame';
  const cues = new CueClock(() => Date.now() - t0);
  const stage = new Stage(page, f, cues, () => Date.now() - t0);

  const manifest = (video: string, bytes: number, sha256: string, durationMs: number, error: string | null): Manifest => ({
    tour: tour.id,
    title: tour.title,
    format,
    video: { file: path.basename(video), width: f.video.width, height: f.video.height, fps: 25, codec: 'vp8', bytes, sha256 },
    firstFrame,
    framesReceived: frames,
    durationMs,
    clock: clockSource,
    shortEligible: format === 'reel' && durationMs <= LIMITS.youtubeShort.maxSeconds * 1000,
    cues: cues.finish(),
    cuesDropped: cues.dropped,
    marks: stage.marks,
    baseHost: new URL(opts.baseUrl).host,
    playwright: version,
    gitSha: gitSha(),
    recordedAt: new Date().toISOString(),
    cleanupFailures,
    error,
  });

  try {
    if (typeof page.screencast?.showOverlay !== 'function') {
      throw new Error(`Playwright ${version} has no page.screencast.showOverlay: it needs ${MIN_PLAYWRIGHT.join('.')} or newer`);
    }
    // ── not filmed: sign in, check the tour can work, set up ──
    if (credentials === null) await page.goto(tour.start);
    else await signIn(page, tour.start, credentials.email, credentials.password);
    await pageReady(page);
    for (const r of tour.requires) await requirement(page, r);
    ready = true;
    for (const s of stepsFor(tour.setup, format)) await act(page, s, vars, null);
    if (opts.cursor) await page.screencast.showActions({ cursor: 'pointer', position: 'top-right' });

    // ── filmed ──
    let arrived: () => void = () => {};
    const first = new Promise<void>((r) => { arrived = r; });
    filming = true;
    await page.screencast.start({
      path: file('.webm'),
      size: f.video,
      quality: 90,
      onFrame: ({ data, timestamp }) => {
        frames += 1;
        if (frames === 1) {
          firstFrame = jpegSize(data);
          // Playwright numbers the video from this frame; its time is the frame's own, in ms since the epoch.
          if (Math.abs(Date.now() - timestamp) < 60_000) t0 = timestamp;
          else { t0 = Date.now(); clockSource = 'first-frame-arrival'; }
          arrived();
        }
      },
    });
    // A page that is not repainting sends no frame; an invisible flicker of the root makes one.
    await page.evaluate(() => { document.documentElement.animate([{ opacity: 0.999 }, { opacity: 1 }], { duration: 120 }); });
    const timedOut = await Promise.race([first.then(() => false), sleep(FIRST_FRAME_MS).then(() => true)]);
    if (timedOut) throw new Error(`no frame from the browser within ${FIRST_FRAME_MS / 1000} s`);
    const problem = frameProblem(firstFrame, f.video);
    if (problem !== null) {
      // Refuse before a grey-padded video exists: stop, and delete the second or two already written.
      filming = false;
      await page.screencast.stop();
      rmSync(file('.webm'), { force: true });
      throw new Error(problem);
    }

    for (const s of stepsFor(tour.steps, format)) await act(page, s, vars, stage);
    await stage.end(tour.endCard.title, tour.endCard.tagline, opts.site, tour.endCard.ms);
    const durationMs = Date.now() - t0;
    await page.screencast.stop();
    filming = false;

    const video = file('.webm');
    const bytes = existsSync(video) ? statSync(video).size : 0;
    if (bytes === 0) throw new Error(`the recording finished but ${video} is missing or empty`);
    const sha256 = createHash('sha256').update(readFileSync(video)).digest('hex');
    const m = manifest(video, bytes, sha256, durationMs, null);
    writeFileSync(file('.srt'), srt(m.cues));
    // Cleanup runs after the manifest is drafted, so its failures are rewritten into it below.
    await runCleanup(page, tour, format, vars, cleanupFailures);
    writeFileSync(file('.json'), `${JSON.stringify({ ...m, cleanupFailures }, null, 2)}\n`);
    const short = format === 'reel' && !m.shortEligible ? ' (longer than a Short: it will post as an ordinary video)' : '';
    return {
      tour: tour.id, format, ok: true, video, durationMs, cleanupFailures: cleanupFailures.length,
      message: `${(durationMs / 1000).toFixed(1)} s, ${frames} frames${short}`,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // CAPTURE FIRST: the screen as it was, then the partial video under a name the next take cannot overwrite.
    await page.screenshot({ path: file('.failed.png'), fullPage: false }).catch(() => undefined);
    let failedVideo: string | null = null;
    if (filming) {
      await page.screencast.stop().catch(() => undefined);
      if (existsSync(file('.webm'))) {
        renameSync(file('.webm'), file('.failed.webm'));
        failedVideo = file('.failed.webm');
      }
    }
    if (ready) await runCleanup(page, tour, format, vars, cleanupFailures);
    const bytes = failedVideo !== null && existsSync(failedVideo) ? statSync(failedVideo).size : 0;
    const m = manifest(failedVideo ?? file('.failed.webm'), bytes, '', t0 === 0 ? 0 : Date.now() - t0, message);
    writeFileSync(file('.failed.json'), `${JSON.stringify(m, null, 2)}\n`);
    const why = e instanceof RequirementNotMet ? `not recorded: ${message}` : message;
    return { tour: tour.id, format, ok: false, video: failedVideo, durationMs: null, message: why, cleanupFailures: cleanupFailures.length };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Cleanup is best effort, and every failure is kept: a sample left behind must be somebody's to-do, not a surprise. */
async function runCleanup(page: Page, tour: Tour, format: FormatId, vars: Map<string, string>, failures: string[]): Promise<void> {
  for (const s of stepsFor(tour.cleanup, format)) {
    try {
      await act(page, s, vars, null);
    } catch (e) {
      failures.push(`${s.kind}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

/* ── main ── */

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes('--help')) {
    console.log(USAGE);
    return 0;
  }
  const opts = parseArgs(argv);
  if (typeof opts === 'string') {
    console.error(`${opts}\n\n${USAGE}`);
    return 2;
  }

  const problems = opts.tours.flatMap(validateTour);
  if (problems.length > 0) {
    console.error(`These tours cannot be recorded until this is fixed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    return 1;
  }
  if (opts.storyboard) {
    const boards = takesFor(opts.tours, opts.formats).map(({ tour, format }) => storyboard(tour, format));
    console.log(boards.join('\n\n'));
    console.log(`\n${boards.length} storyboard(s). Nothing was recorded (--storyboard).`);
    return 0;
  }
  if (opts.check) {
    for (const t of opts.tours) {
      const plan = t.formats.map((f) => `${f} at least ${(plannedMs(t, f) / 1000).toFixed(0)} s`).join(', ');
      console.log(`ok  ${t.id}: ${stepsFor(t.steps, 'landscape').length} filmed steps; ${plan}`);
    }
    console.log(`${opts.tours.length} tour(s) valid. Nothing was recorded (--check).`);
    return 0;
  }

  const plan = runProblems(opts.tours, opts.formats);
  if (plan.length > 0) {
    console.error(`This run cannot be recorded as asked:\n${plan.map((p) => `  - ${p}`).join('\n')}`);
    return 1;
  }

  const refusals = [
    baseUrlProblem(opts.baseUrl.replace(/\/$/, ''), opts.allowRemote),
    outputDirProblem(ROOT, opts.out, realpathNearest),
    opts.storageState === undefined ? null : outputDirProblem(ROOT, opts.storageState, realpathNearest),
    opts.storageState === undefined || existsSync(opts.storageState) ? null : `${opts.storageState} does not exist`,
  ].filter((p): p is string => p !== null);
  if (refusals.length > 0) {
    console.error(refusals.map((r) => `refused: ${r}`).join('\n'));
    return 1;
  }

  let credentials: Credentials | null = null;
  if (opts.storageState === undefined) {
    const email = process.env['PROMO_EMAIL'] ?? '';
    const password = process.env['PROMO_PASSWORD'] ?? '';
    const missing = [email === '' ? 'PROMO_EMAIL' : null, password === '' ? 'PROMO_PASSWORD' : null].filter((n) => n !== null);
    if (missing.length > 0) {
      console.error(`refused: ${missing.join(' and ')} not set. Set them for a dedicated promo account, or pass --storage-state.`);
      return 1;
    }
    credentials = { email, password };
  }

  const require = createRequire(path.join(ROOT, 'apps/web/package.json'));
  const pw = require('@playwright/test') as Playwright;
  const version = playwrightVersion(require);
  if (!atLeast(version, MIN_PLAYWRIGHT)) {
    console.error(`refused: Playwright ${version} cannot draw overlays; page.screencast needs ${MIN_PLAYWRIGHT.join('.')} or newer`);
    return 1;
  }

  mkdirSync(opts.out, { recursive: true });
  const browser = await pw.chromium.launch({ headless: !opts.headed });
  const takes: Take[] = [];
  try {
    // The same plan runProblems checked above, so what is filmed is what was checked.
    for (const { tour, format } of takesFor(opts.tours, opts.formats)) {
      console.log(`recording ${tour.id} (${format}) …`);
      const take = await record(browser, tour, format, opts, credentials, version);
      takes.push(take);
      console.log(`${take.ok ? 'done' : 'FAILED'}  ${take.tour} ${take.format}: ${take.message}${take.video === null ? '' : `\n      ${take.video}`}`);
      if (take.cleanupFailures > 0) console.log(`      ${take.cleanupFailures} cleanup step(s) failed: see the .json beside the video`);
    }
  } finally {
    await browser.close();
  }
  const failed = takes.filter((t) => !t.ok).length;
  console.log(`${takes.length - failed} of ${takes.length} take(s) recorded into ${opts.out}`);
  return failed === 0 ? 0 : 1;
}

const invokedDirectly = process.argv[1] !== undefined && /record\.mts$/.test(process.argv[1]);
if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e: unknown) => { console.error(e instanceof Error ? e.stack ?? e.message : String(e)); process.exitCode = 1; },
  );
}
