/**
 * EVERY RULE A TOUR MUST KEEP, checked before a frame is filmed. record.mts
 * refuses to start while `validateTour` returns anything, and the unit tests
 * run it over every shipped tour.
 *
 * The rules are the repo's own, applied to a public video:
 *
 * - IDENTITY, NEVER POSITION. Targets name test ids, the app's data-/aria-
 *   attributes, roles or labels. No unknown fields (a `nth` or a raw `css`
 *   smuggled into a tour object is refused by name), and `hasText` only for
 *   text this tour entered itself.
 * - NO INVENTED NUMBER. A caption or card carries no digits: a number on
 *   screen must be the app's, read off the page.
 * - THE PARSER IS THE PRODUCT. No caption credits a model with the breakdown,
 *   ever; a caption that names a model at all must say `provenance: 'model'`.
 * - NO PATH TRICKS in a file name, and nothing but invented scripts uploaded.
 * - A REEL STAYS A SHORT: the planned length of a vertical video is kept under
 *   three minutes with room to spare for waits nobody can plan.
 */
import { claimsModelBuilds, mentionsModel } from './claims';
import { REEL_PLAN_LIMIT_MS } from './formats';
import { placeholders } from './select';
import {
  FORMAT_IDS, chain, fileNameOf, stepsFor, takesFor, targetsOf,
  type FileSpec, type FormatId, type Step, type Target, type Tour,
} from './tour';

/** Held after every action, so a viewer sees what it did. */
export const DWELL_MS = 700;
/** Between keystrokes when a tour types, slow enough to read. */
export const TYPE_DELAY_MS = 70;
/** A smooth scroll's allowance. */
export const SCROLL_MS = 1100;
export const CAPTION_MAX = 80;
export const CARD_TITLE_MAX = 40;
export const CARD_SUBTITLE_MAX = 90;
export const LABEL_MAX = 40;

/** How long a caption stays up at least: about sixteen characters a second, never under 1.6 s. */
export function readMs(text: string): number {
  return Math.max(1600, 60 * text.length);
}

const TEST_ID = /^[a-z0-9][a-z0-9-]*$/;
const ATTR_NAME = /^(?:data-[a-z0-9-]+|aria-[a-z]+)$/;
const REMEMBER_ATTR = /^data-[a-z0-9-]+$/;
const FIXTURE_NAME = /^[a-z0-9-]+\.(?:pdf|fdx|fountain|txt)$/;
const BOOK_NAME = /^[A-Za-z0-9][A-Za-z0-9 ()._-]*\.pdf$/;
const ART_NAME = /^[a-z0-9-]+\.png$/;
const HEX = /^#[0-9a-f]{6}$/;
const VAR_NAME = /^[a-z][a-zA-Z0-9]*$/;
const TOUR_ID = /^[a-z0-9][a-z0-9-]*$/;
/** A path on the base URL: starts with one slash, no scheme, no host, no spaces. */
const PATH = /^\/(?!\/)[^\s\\]*$/;
/** An API path on the app, asked through the signed-in session: no query, no host. */
const API_PATH = /^\/api\/[a-z0-9][a-z0-9/-]*$/;
const FIELD = /^[a-zA-Z][a-zA-Z0-9]*$/;

const ROLES = new Set(['button', 'link', 'option', 'checkbox', 'textbox', 'heading', 'tab', 'combobox']);
const KEYS: Readonly<Record<Target['by'], ReadonlySet<string>>> = {
  element: new Set(['by', 'testId', 'attr', 'attrPrefix', 'hasText', 'within']),
  role: new Set(['by', 'role', 'name', 'within']),
  label: new Set(['by', 'label', 'within']),
};

type OnScreen = 'caption' | 'card title' | 'card line' | 'end card title' | 'end card line' | 'highlight label';
const LIMIT: Readonly<Record<OnScreen, number>> = {
  'caption': CAPTION_MAX,
  'card title': CARD_TITLE_MAX,
  'card line': CARD_SUBTITLE_MAX,
  'end card title': CARD_TITLE_MAX,
  'end card line': CARD_SUBTITLE_MAX,
  'highlight label': LABEL_MAX,
};

/** What is wrong with a piece of on-screen text; empty when nothing is. */
export function onScreenProblems(text: string, what: OnScreen, provenance?: 'model'): string[] {
  const out: string[] = [];
  if (text.trim() === '') return [`${what} is empty`];
  if (/\d/.test(text)) out.push(`${what} "${text}" has a digit: a number on screen must come from the app, not from a caption`);
  const claim = claimsModelBuilds(text);
  if (claim !== null) out.push(`${what} "${text}" credits a model with the parser's work (${claim})`);
  else if (mentionsModel(text) && provenance !== 'model') {
    out.push(`${what} "${text}" names a model: mark it provenance 'model' if it describes model output, or reword it`);
  }
  if (provenance === 'model' && what !== 'caption') out.push(`${what}: only a caption can carry model provenance`);
  if (text.length > LIMIT[what]) out.push(`${what} "${text}" is ${text.length} characters; at most ${LIMIT[what]} read on a phone`);
  if (/[\r\n]/.test(text)) out.push(`${what} "${text}" has a line break; the overlay wraps by itself`);
  // The captions and the end card's line become the post text (posting.ts postText).
  if (/[<>]/.test(text)) out.push(`${what} "${text}": YouTube refuses < and > in a title or description, and this becomes the post`);
  return out;
}

/** The names a tour types or uploads — the only text `hasText` may match. */
function enteredBy(step: Step): string[] {
  if (step.kind === 'type') return [step.text];
  if (step.kind === 'upload') {
    const name = fileNameOf(step.file);
    return [name, name.replace(/\.[a-z0-9]+$/i, '')];
  }
  return [];
}

function targetProblems(t: Target, entered: ReadonlySet<string>, vars: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const target of chain(t)) {
    const allowed = KEYS[target.by];
    for (const key of Object.keys(target)) {
      if (!allowed.has(key)) {
        out.push(`unknown target field "${key}": a target is an identity — no positions (nth, first, last) and no raw CSS`);
      }
    }
    switch (target.by) {
      case 'element': {
        const attrs = [...Object.entries(target.attr ?? {}), ...Object.entries(target.attrPrefix ?? {})];
        if (target.testId === undefined && attrs.length === 0) out.push('an element target needs a test id or an attribute');
        if (target.testId !== undefined && !TEST_ID.test(target.testId)) out.push(`test id "${target.testId}" is not a test id`);
        for (const [name, value] of attrs) {
          if (!ATTR_NAME.test(name)) out.push(`attribute "${name}": only the app's data- and aria- attributes, never a styling hook`);
          if (value === '' || /[\r\n]/.test(value)) out.push(`attribute "${name}" needs a one-line value`);
          for (const p of placeholders(value)) {
            if (!vars.has(p)) out.push(`{{${p}}} is used before a remember step reads it`);
          }
        }
        if (target.hasText !== undefined && !entered.has(target.hasText)) {
          out.push(`hasText "${target.hasText}" is not text this tour typed or uploaded; screen text from a script never identifies anything`);
        }
        break;
      }
      case 'role':
        if (!ROLES.has(target.role)) out.push(`role "${target.role}" is not one a tour may use`);
        if (target.name.trim() === '') out.push(`a ${target.role} target needs its accessible name`);
        break;
      case 'label':
        if (target.label.trim() === '') out.push('a label target needs the label');
        break;
    }
  }
  return out;
}

function fileProblems(file: FileSpec): string[] {
  switch (file.kind) {
    case 'fixture':
      return FIXTURE_NAME.test(file.name) ? [] : [`fixture "${file.name}" must be a plain file name in scripts/promo/fixtures (a-z, 0-9, -; .pdf .fdx .fountain .txt)`];
    case 'book': {
      const out: string[] = [];
      if (!BOOK_NAME.test(file.fileName)) out.push(`book "${file.fileName}" must be a plain .pdf file name`);
      if (file.pages.length === 0) out.push(`book "${file.fileName}" has no pages`);
      for (const [i, page] of file.pages.entries()) {
        if (page.trim() === '') out.push(`book "${file.fileName}" page ${i + 1} is empty`);
        if ([...page].some((ch) => ch !== '\n' && (ch < ' ' || ch > '~'))) out.push(`book "${file.fileName}" page ${i + 1}: printable ASCII only`);
      }
      return out;
    }
    case 'art': {
      const out: string[] = [];
      if (!ART_NAME.test(file.fileName)) out.push(`picture "${file.fileName}" must be a plain .png file name`);
      const a = file.art;
      const colours = a.draw === 'garmentCard' ? [a.look.cloth, a.look.trim]
        : a.draw === 'fabricCard' ? [a.cloth]
          : a.draw === 'patternCard' ? [a.ground, a.ink]
            : [...a.palette, a.look.cloth, a.look.trim];
      for (const c of colours) {
        if (c !== undefined && !HEX.test(c)) out.push(`picture "${file.fileName}": colour "${c}" must be #rrggbb`);
      }
      if (a.draw === 'moodTile' && (a.palette.length === 0 || a.palette.length > 4)) out.push(`picture "${file.fileName}": a mood tile takes one to four colours`);
      return out;
    }
  }
}

function between(n: number, lo: number, hi: number): boolean {
  return Number.isInteger(n) && n >= lo && n <= hi;
}

function stepProblems(step: Step, formats: readonly FormatId[], filmed: boolean): string[] {
  const out: string[] = [];
  if (step.only !== undefined && !formats.includes(step.only)) out.push(`only "${step.only}", which this tour does not record`);
  if (!filmed && (step.kind === 'card' || step.kind === 'caption' || step.kind === 'clearCaption' || step.kind === 'highlight')) {
    out.push(`a ${step.kind} outside the filmed steps would never be seen`);
  }
  switch (step.kind) {
    case 'card':
      out.push(...onScreenProblems(step.title, 'card title'));
      if (step.subtitle !== undefined) out.push(...onScreenProblems(step.subtitle, 'card line'));
      if (!between(step.ms, 800, 8000)) out.push('a card shows for 800 to 8000 ms');
      break;
    case 'caption':
      out.push(...onScreenProblems(step.text, 'caption', step.provenance));
      break;
    case 'goto':
      if (!PATH.test(step.path)) out.push(`goto "${step.path}": a path on the app, starting with one slash`);
      break;
    case 'waitFor':
    case 'waitCount':
      if (!between(step.timeoutMs, 1, 120_000)) out.push('a wait times out between 1 ms and two minutes');
      if (step.kind === 'waitCount' && !between(step.count, 0, 10_000)) out.push('waitCount needs a whole count');
      break;
    case 'type':
      if (step.text === '' || step.text.length > 200 || /[\r\n]/.test(step.text)) out.push('type takes one line of up to 200 characters (press Enter as its own step)');
      break;
    case 'press':
      if (step.key.trim() === '' || step.key.length > 30) out.push('press needs a key name, e.g. Enter');
      break;
    case 'select':
      if (step.label.trim() === '') out.push('select needs the option label');
      break;
    case 'upload':
      out.push(...fileProblems(step.file));
      break;
    case 'scrollBy':
      if (!Number.isInteger(step.px) || step.px === 0 || Math.abs(step.px) > 5000) out.push('scrollBy takes a whole number of pixels, not zero, at most 5000');
      break;
    case 'highlight':
      if (!between(step.ms, 300, 8000)) out.push('a highlight shows for 300 to 8000 ms');
      if (step.label !== undefined) out.push(...onScreenProblems(step.label, 'highlight label'));
      break;
    case 'pause':
      if (!between(step.ms, 0, 10_000)) out.push('a pause is 0 to 10000 ms');
      break;
    case 'remember':
      if (!REMEMBER_ATTR.test(step.attribute)) out.push(`remember reads a data- attribute, not "${step.attribute}"`);
      if (!VAR_NAME.test(step.as)) out.push(`remember as "${step.as}": a name like bookId`);
      break;
    case 'clearCaption':
    case 'click':
    case 'scrollTo':
      break;
  }
  return out;
}

/** The least the filmed part of a tour can take in one format, in milliseconds. Waits on the app are on top. */
export function plannedMs(tour: Tour, format: FormatId): number {
  let ms = tour.endCard.ms;
  for (const s of stepsFor(tour.steps, format)) {
    switch (s.kind) {
      case 'card': case 'highlight': case 'pause': ms += s.ms; break;
      case 'caption': ms += readMs(s.text); break;
      case 'type': ms += s.text.length * TYPE_DELAY_MS + DWELL_MS; break;
      case 'click': case 'press': case 'select': case 'upload': ms += DWELL_MS; break;
      case 'scrollTo': case 'scrollBy': ms += SCROLL_MS; break;
      default: break;
    }
  }
  return ms;
}

/**
 * Why a run cannot be filmed as asked: a tour that leaves a sample behind,
 * queued for more than one take. Its requirements refuse while the sample is
 * there, so the second take could only be refused; better to say so before a
 * browser opens, with what resets it.
 */
export function runProblems(tours: readonly Tour[], formats: readonly FormatId[]): string[] {
  const takes = takesFor(tours, formats);
  const unique = [...new Map(tours.map((t) => [t.id, t])).values()];
  return unique.flatMap((t) => {
    const n = takes.filter((k) => k.tour.id === t.id).length;
    return t.leavesBehind === null || n <= 1
      ? []
      : [`${t.id}: one take per run, and this run asks for ${n}. A take leaves ${t.leavesBehind}. Pass --format landscape or --format reel`];
  });
}

/** Every problem with a tour, each prefixed with where it is. An empty list means it may be recorded. */
export function validateTour(tour: Tour): string[] {
  const out: string[] = [];
  const at = (where: string, problems: readonly string[]): void => {
    for (const p of problems) out.push(`${tour.id} ${where}: ${p}`);
  };

  if (!TOUR_ID.test(tour.id)) at('id', ['a tour id is a-z, 0-9 and -']);
  if (tour.title.trim() === '') at('title', ['a tour needs a title']);
  if (tour.leavesBehind !== null && tour.leavesBehind.trim() === '') at('leavesBehind', ['say what a take leaves and what resets it']);
  if (/[<>]/.test(tour.title)) at('title', ['YouTube refuses < and > in a title or description, and the tour title becomes the post\'s title']);
  if (!PATH.test(tour.start)) at('start', [`"${tour.start}" must be a path on the app, starting with one slash`]);
  if (tour.formats.length === 0) at('formats', ['a tour records at least one format']);
  for (const f of tour.formats) if (!FORMAT_IDS.includes(f)) at('formats', [`unknown format "${f}"`]);
  if (new Set(tour.formats).size !== tour.formats.length) at('formats', ['a format is listed twice']);

  const first = tour.steps[0];
  if (first === undefined || first.kind !== 'card' || first.only !== undefined) at('steps', ['the first filmed step must be a title card, in every format']);
  for (const f of tour.formats) {
    if (!stepsFor(tour.steps, f).some((s) => s.kind === 'caption')) at('steps', [`no caption in the ${f} version`]);
  }
  at('end card', onScreenProblems(tour.endCard.title, 'end card title'));
  at('end card', onScreenProblems(tour.endCard.tagline, 'end card line'));
  if (!between(tour.endCard.ms, 1500, 8000)) at('end card', ['the end card shows for 1500 to 8000 ms']);

  // Every name the tour enters anywhere: a requirement may name a thing the tour is about to create.
  const everEntered = new Set([...tour.setup, ...tour.steps, ...tour.cleanup].flatMap(enteredBy));
  for (const [i, r] of tour.requires.entries()) {
    const where = `requires[${i}]`;
    if (r.why.trim() === '') at(where, ['say what to set up when this is not true']);
    if (r.kind === 'answer') {
      if (!API_PATH.test(r.path)) at(where, [`"${r.path}" must be an /api/ path on the app, with no host and no query`]);
      const fields = Object.keys(r.expect);
      if (fields.length === 0) at(where, ['an answer that expects nothing checks nothing: name each field and its value']);
      for (const f of fields) if (!FIELD.test(f)) at(where, [`"${f}" is not a plain field name`]);
    } else {
      at(where, targetProblems(r.target, everEntered, new Set()));
    }
    if (r.kind === 'absent') {
      if (r.once.length === 0) at(where, ['an absence is only known once the content has loaded: name what shows it has']);
      for (const o of r.once) at(where, targetProblems(o, everEntered, new Set()));
    }
    if (!between(r.timeoutMs, 1, 120_000)) at(where, ['a requirement times out between 1 ms and two minutes']);
  }

  // In order, so a name is typed before it is matched and an id is read before it is used.
  const entered = new Set<string>();
  const vars = new Set<string>();
  const phases: readonly (readonly [string, readonly Step[], boolean])[] = [
    ['setup', tour.setup, false], ['steps', tour.steps, true], ['cleanup', tour.cleanup, false],
  ];
  for (const [phase, steps, filmed] of phases) {
    for (const [i, step] of steps.entries()) {
      const where = `${phase}[${i}] (${step.kind})`;
      at(where, stepProblems(step, tour.formats, filmed));
      // targetProblems walks the containers itself, so only the step's own target is passed.
      const own = targetsOf(step)[0];
      if (own !== undefined) at(where, targetProblems(own, entered, vars));
      for (const name of enteredBy(step)) entered.add(name);
      if (step.kind === 'remember') {
        if (vars.has(step.as)) at(where, [`{{${step.as}}} is remembered twice; give each its own name`]);
        vars.add(step.as);
      }
    }
  }

  if (tour.formats.includes('reel')) {
    const ms = plannedMs(tour, 'reel');
    if (ms > REEL_PLAN_LIMIT_MS) {
      at('length', [`the reel is planned at ${Math.round(ms / 1000)} s; keep it under ${REEL_PLAN_LIMIT_MS / 1000} s so it stays a Short`]);
    }
  }
  return out;
}
