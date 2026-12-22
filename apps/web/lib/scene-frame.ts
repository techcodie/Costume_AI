/**
 * ── WHAT A SCENE FRAME SAYS, DECIDED ONCE ──
 *
 * Scene Studio draws each scene as a frame in a filmstrip: a picture band
 * coloured by the time of day, the scene's label large in it, the speaking cast
 * as initial circles, and a caption underneath. That is sir's Scene Studio
 * (his `s2` card, 2 and 10 December 2026). Every fact a frame shows is decided
 * here, in plain functions, so the frame, its accessible name, the merge
 * checkbox and the scene panel cannot spell one fact two ways.
 *
 * Nothing here reads the heading's TEXT to find a fact in it. The parser has
 * already read the heading; a second reading in the browser would be a second
 * parser, and the two would disagree on exactly the headings that matter. The
 * one fact taken from the heading here — the story day it prints — is read by
 * the parser's own story-day rule, the heading reading the browser is allowed
 * (one-parse-path.spec.ts).
 */
import { storyDayCandidates } from '@costume/screenplay-parser/story-day';

import type { BodyElement, Scene } from './api';
import { NO_NUMBER, SCENE_KIND_LABEL, formatEighths, formatPages } from './format';
import { anyCorrected, scriptTimeWords, shownHeading, shownIntExt, shownTime } from './heading-correction';

/* ── the label ──────────────────────────────────────────────────────────── */

/**
 * The one label a scene goes by on this page.
 *
 * - `printed`: the number the script prints, as printed — 47, 47A. Never
 *   padded, never renumbered after an add or a merge.
 * - `ours`: `#N`, our own count, on a script that prints no scene numbers. The
 *   `#` is the marker that says so, and it travels into every accessible name.
 * - `missing`: a scene with no number in a script that numbers the others.
 *   That absence is a fact about this scene, so it is said, not filled in.
 */
export interface FrameLabel {
  text: string;
  ours: boolean;
  missing: boolean;
}

export function frameLabel(
  scene: Pick<Scene, 'displayNumber' | 'index'>,
  /** Does this script number any scene at all? */
  showNumbers: boolean,
): FrameLabel {
  if (scene.displayNumber !== null && scene.displayNumber !== '') {
    return { text: scene.displayNumber, ours: false, missing: false };
  }
  if (showNumbers) return { text: NO_NUMBER, ours: false, missing: true };
  return { text: `#${scene.index + 1}`, ours: true, missing: false };
}

/**
 * Does this script print a number for any scene? The `showNumbers` every
 * label takes: where it does, a scene it left unnumbered says "no number".
 * The same test `frameLabel` makes of one scene.
 */
export function printsSceneNumbers(scenes: readonly Pick<Scene, 'displayNumber'>[]): boolean {
  return scenes.some((s) => s.displayNumber !== null && s.displayNumber !== '');
}

/**
 * The label in a sentence: "scene 47", "scene #12", "scene with no number".
 * Used for every accessible name, so what a screen reader hears carries the
 * same marker the eye reads.
 */
export function spokenLabel(label: FrameLabel): string {
  return label.missing ? 'scene with no number' : `scene ${label.text}`;
}

/**
 * What a heading reads as when the parser found none. Said, never blank — and
 * said as what was FOUND, not as a fact about the script: a whole document the
 * parser could not split comes back as one scene with an empty heading while
 * its headings are printed on the page.
 */
export const NO_HEADING = 'no heading found';

/**
 * What the panel says for a heading fact (INT/EXT, place, time) the parser did
 * not read. A null field is not "the heading prints none": a heading the parser
 * cannot read (another language, an unknown layout) prints all three, and a
 * scene added by hand was never read from a script at all — its INT/EXT and
 * place are left empty on purpose under a heading that may state both.
 */
export function unreadFact(scene: Pick<Scene, 'origin'>): string {
  return scene.origin === 'added' ? 'added by hand, not read from a script' : 'not read from the heading';
}

/* ── the tone ───────────────────────────────────────────────────────────── */

export type FrameTone = 'day' | 'night' | 'dusk' | 'unknown';

/*
 * The parser's resolved times of day (packages/screenplay-parser heading.ts,
 * ABSOLUTE and SELF_RESOLVING), grouped into sir's three picture colours.
 * Twilight is his `dusk`; before dawn is still dark, so it is night.
 */
const NIGHT = new Set(['NIGHT', 'MIDNIGHT', 'PRE-DAWN']);
const DUSK = new Set(['DUSK', 'DAWN', 'EVENING', 'SUNSET', 'SUNRISE', 'MAGIC HOUR']);
const DAY = new Set(['DAY', 'MORNING', 'AFTERNOON', 'NOON']);

/**
 * The picture band's colour, from the time of day THE PARSER RESOLVED.
 *
 * `unknown` when the parser resolved none — a heading that prints no time of
 * day gets a plain band, not a guessed one. A word outside the vocabulary is
 * also `unknown`: colouring it would be claiming a time nobody read.
 */
export function frameTone(timeOfDay: string | null): FrameTone {
  if (timeOfDay === null) return 'unknown';
  const t = timeOfDay.trim().toUpperCase();
  if (NIGHT.has(t)) return 'night';
  if (DUSK.has(t)) return 'dusk';
  if (DAY.has(t)) return 'day';
  return 'unknown';
}

/**
 * The story day this scene's heading PRINTS — `DAY 12 <place>` gives 12 — or
 * null when it prints none. Some series scripts print it on every heading and
 * nothing else: no INT/EXT, no time. Read by the story-day rule on this scene
 * ALONE, so it is this heading's own number, never one carried from a
 * neighbour or a day the rule derived.
 */
export function printedDay(
  scene: Pick<Scene, 'slug' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited'>,
): number | null {
  return storyDayCandidates([scene]).days[0]?.printedDay ?? null;
}

/**
 * Sir's "INT · NIGHT" chip, from parsed fields only — null when the parser
 * found none of them, so no chip is drawn rather than a dash that looks like
 * data. A printed story day leads it ("DAY 12 · INT · NIGHT"): on a script
 * whose headings print nothing else, it is the chip. An inherited time keeps
 * its ↩, as it does everywhere else on the page.
 */
export function frameChip(
  scene: Pick<Scene, 'slug' | 'intExt' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited' | 'headingCorrection'>,
): { day: number | null; intExt: string | null; time: string | null; inherited: boolean } | null {
  const day = printedDay(scene);
  /* A PERSON'S CORRECTION, where there is one: the chip says what the heading
     says now, and `chipCorrection` says it was corrected and what the script
     said — the frame draws the mark from that. A corrected time is stated, so
     it is never "carried from the previous scene". */
  const side = shownIntExt(scene);
  const when = shownTime(scene);
  const intExt = side.value !== null && side.value !== '' ? side.value : null;
  const time = when.value !== null && when.value !== '' ? when.value : null;
  if (day === null && intExt === null && time === null) return null;
  return { day, intExt, time, inherited: time !== null && !when.corrected && scene.timeOfDayInherited };
}

/**
 * Was the chip's INT/EXT or time corrected by a person — and what does the
 * script's own chip say? Null when neither was. The frame and the panel plate
 * draw the "corrected" mark from this, so neither can mark one and not the other.
 */
export function chipCorrection(
  scene: Pick<Scene, 'slug' | 'intExt' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited' | 'headingCorrection'>,
): { script: string } | null {
  const side = shownIntExt(scene);
  const when = shownTime(scene);
  if (!side.corrected && !when.corrected) return null;
  // The time in the script's words: a carried time is said to be carried (`scriptTimeWords`).
  const time = when.corrected ? scriptTimeWords(scene) : when.script;
  const said = [side.script, time].filter((x): x is string => x !== null && x !== '').join(' · ');
  return { script: said === '' ? 'nothing here' : said };
}

/** The chip's words up to its time, as drawn: "DAY 12 · INT". The time is drawn after, with its ↩. */
export function chipLead(chip: { day: number | null; intExt: string | null }): string {
  return [chip.day === null ? null : `DAY ${chip.day}`, chip.intExt].filter((x) => x !== null).join(' · ');
}

/* ── the band's accessible name ─────────────────────────────────────────── */

/**
 * What the band button is called. Its aria-label REPLACES everything drawn
 * inside the band, so whatever the band shows that the heading does not say
 * must be in the name too — in the order the eye meets it: a time carried from
 * the previous scene, ADDED, the kind (and where else an intercut plays), the
 * approval, the revision mark. The heading's own INT/EXT and printed time are
 * not said twice: the heading already says them.
 */
export function bandName(
  scene: Pick<
    Scene,
    'slug' | 'intExt' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited' | 'sceneKind' | 'intercutWith' | 'origin'
    | 'approvedAt' | 'revisionMarked' | 'headingCorrection'
  >,
  label: FrameLabel,
): string {
  const shown = shownHeading(scene);
  const heading = shown.value.trim() === '' ? NO_HEADING : shown.value;
  const chip = frameChip(scene);
  const kind = SCENE_KIND_LABEL[scene.sceneKind];
  const parts = [`${spokenLabel(label)}: ${heading}`];
  /* The caption's "corrected" mark, said: the name replaces what the band shows. */
  if (shown.corrected) parts.push(`heading corrected by hand, the script says ${shown.script}`);
  if (chip !== null && chip.inherited && chip.time !== null) parts.push(`${chip.time} carried from the previous scene`);
  if (scene.origin === 'added') parts.push('added by hand');
  if (kind !== undefined) {
    parts.push(kind.toLowerCase());
    if (scene.sceneKind === 'intercut' && scene.intercutWith.length > 0) parts.push(`also plays at ${scene.intercutWith.join(' and ')}`);
  }
  if (scene.approvedAt !== null) parts.push('approved');
  if (scene.revisionMarked) parts.push('a line carries a revision mark');
  return parts.join(', ');
}

/* ── the cast circles ───────────────────────────────────────────────────── */

export interface CastCircle {
  /** The cue, made unique within the scene. Stable for the same scene. */
  key: string;
  name: string;
  initials: string;
  /** Which of the circle colours, 0–7, from the name — the same name, the same colour. */
  tone: number;
}

export interface CastCircles {
  circles: CastCircle[];
  /** Present speakers beyond the circles drawn. */
  more: number;
  /** Heard, not seen: counted, never drawn as a face. */
  voiceOnly: number;
  /** Everybody who speaks in the scene. Never "characters": silent presence is not detected. */
  speaking: number;
}

/**
 * Up to `max` circles for the people IN THE SCENE who speak — seen, or heard
 * off-screen from inside the location — in the parser's order. A voice-only
 * cue needs no costume and has no face in the scene, so it is counted and
 * never drawn.
 */
export function castCircles(scene: Pick<Scene, 'characters'>, max = 4): CastCircles {
  const present = scene.characters.filter((c) => c.physicallyPresent);
  const seen = new Map<string, number>();
  const circles = present.slice(0, Math.max(0, max)).map((c) => {
    const n = seen.get(c.cue) ?? 0;
    seen.set(c.cue, n + 1);
    return {
      key: n === 0 ? c.cue : `${c.cue}~${n}`,
      name: c.cue,
      initials: initialsOf(c.cue),
      tone: toneOf(c.cue),
    };
  });
  return {
    circles,
    more: Math.max(0, present.length - circles.length),
    voiceOnly: scene.characters.length - present.length,
    speaking: scene.characters.length,
  };
}

const SEGMENTER: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/** The first user-perceived character of a word that is a letter or a digit. */
function firstGrapheme(word: string): string {
  const parts = SEGMENTER === null
    ? Array.from(word)
    : Array.from(SEGMENTER.segment(word), (s) => s.segment);
  return parts.find((g) => /[\p{L}\p{N}]/u.test(g)) ?? '';
}

/**
 * Initials for a cue: the first character of its first and last words.
 *
 * - A printed extension — (V.O.), (CONT'D) — is not part of the name.
 * - "First character" is a GRAPHEME, so a Devanagari conjunct or a letter
 *   with its vowel sign stays whole instead of leaving a stray mark.
 * - Upper-cased by the locale rules, which leave a script without case alone.
 * - Empty when the cue holds no letter or digit at all.
 */
export function initialsOf(name: string): string {
  const bare = name.replace(/\([^)]*\)/g, ' ');
  const words = bare.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const first = words[0];
  if (first === undefined) return '';
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const out = firstGrapheme(first) + (last === undefined ? '' : firstGrapheme(last));
  return out.toLocaleUpperCase();
}

/** A small stable hash of the name, so a person keeps one colour across frames. */
function toneOf(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h % 8;
}

/* ── the writing system ─────────────────────────────────────────────────── */

/**
 * `deva` when the text holds Devanagari, for CSS only: tracking and caps that
 * suit a Latin heading break a Devanagari one, and its vowel signs need line
 * height. No language is guessed — a script is a property of the characters.
 */
export function scriptOf(text: string): 'deva' | null {
  return /\p{Script=Devanagari}/u.test(text) ? 'deva' : null;
}

/* ── the length ─────────────────────────────────────────────────────────── */

export type LengthText =
  | { kind: 'measured' | 'estimated'; text: string; source: string }
  | { kind: 'unmeasurable' | 'unrecorded'; text: string };

/**
 * The scene's length as the caption says it.
 *
 * - Not in the script (an added scene): there is nothing to measure, ever.
 * - No length stored, or a stored length of nothing: "length not recorded".
 *   The parser's own minimum is 1/8, so this is a stored or added row — and a
 *   row that silently vanished would read as "we forgot".
 * - Otherwise eighths, NEVER without their source.
 */
export function lengthText(scene: Pick<Scene, 'eighths' | 'eighthsSource'>): LengthText {
  if (scene.eighthsSource === 'unmeasurable') return { kind: 'unmeasurable', text: 'not in the script' };
  const text = formatEighths(scene.eighths);
  if (text === null) return { kind: 'unrecorded', text: 'length not recorded' };
  return scene.eighthsSource === 'measured'
    ? { kind: 'measured', text, source: 'meas.' }
    : { kind: 'estimated', text, source: 'est.' };
}

/* ── moving between scenes ──────────────────────────────────────────────── */

/**
 * The scene one step along, BY ID. Clamps at both ends. An id that is not in
 * the list (or none) starts from the end the step comes from: forward from
 * nothing is the first scene, back from nothing the last.
 */
export function stepScene(
  ids: readonly string[],
  currentId: string | null,
  step: 1 | -1,
): string | null {
  if (ids.length === 0) return null;
  const at = currentId === null ? -1 : ids.indexOf(currentId);
  const from = at < 0 ? (step === 1 ? -1 : ids.length) : at;
  const next = Math.min(ids.length - 1, Math.max(0, from + step));
  return ids[next] ?? null;
}

/**
 * The scenes either side of this one, by id — null at an end, and null both
 * ways for a scene that is not in the list. Nothing here is a position a
 * reader sees: "3 of 40" would be our count read as a scene number.
 */
export function neighbours(
  ids: readonly string[],
  currentId: string | null,
): { prev: string | null; next: string | null } {
  const at = currentId === null ? -1 : ids.indexOf(currentId);
  if (at < 0) return { prev: null, next: null };
  return { prev: ids[at - 1] ?? null, next: ids[at + 1] ?? null };
}

/* ── the hover read ─────────────────────────────────────────────────────── */

export interface ReadLine {
  /** The element's place in this scene's body, which a read never reorders. */
  at: number;
  type: BodyElement['type'];
  text: string;
}

/**
 * The opening of the scene, verbatim, for the frame's hover read: the first
 * `max` lines that carry text, and whether the scene goes on past them. The
 * frame always says where the rest is, so a cut is never silent.
 */
export function readLines(
  elements: readonly Pick<BodyElement, 'type' | 'text'>[],
  max = 6,
): { lines: ReadLine[]; more: boolean } {
  const lines: ReadLine[] = [];
  let more = false;
  elements.forEach((e, at) => {
    if (e.text.trim() === '') return;
    if (lines.length < max) lines.push({ at, type: e.type, text: e.text });
    else more = true;
  });
  return { lines, more };
}

/* ── the find box ───────────────────────────────────────────────────────── */

/**
 * What a find compares: the same words whatever their case, accents composed
 * one way, runs of spaces as one. Upper case without a locale, so the answer
 * does not depend on the machine's language. Devanagari has no case and is
 * only composed.
 */
export function foldForFind(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().toUpperCase();
}

/**
 * Does this scene answer sir's "Find a scene or character" box?
 *
 * Three things, all as the page already shows them: the scene's label (the
 * whole label, so `4` is the label 4 and never the label 14; a leading `#` is optional on
 * either side), the heading as printed, and the cue of anyone who speaks in
 * it, voices included. This is a search for the reader's words, not a
 * reading of the heading: nothing found here becomes a fact about the scene.
 * An empty query, or a lone `#`, matches everything.
 */
export function sceneMatches(
  scene: Pick<Scene, 'displayNumber' | 'index' | 'slug' | 'characters' | 'headingCorrection'>,
  query: string,
  /** Does this script number any scene at all? See frameLabel. */
  showNumbers: boolean,
): boolean {
  const bare = (text: string): string => text.replace(/^#\s*/, '');
  const q = foldForFind(query);
  // Nothing typed yet, or only the `#` of a label on its way.
  if (bare(q) === '') return true;
  const label = frameLabel(scene, showNumbers);
  if (!label.missing && bare(foldForFind(label.text)) === bare(q)) return true;
  if (foldForFind(scene.slug).includes(q)) return true;
  // A corrected heading is found by what the frame now shows, as well as by the script's words.
  if (foldForFind(shownHeading(scene).value).includes(q)) return true;
  return scene.characters.some((c) => foldForFind(c.cue).includes(q));
}

/* ── the strip's head ───────────────────────────────────────────────────── */

/**
 * Sir's "Scenes · 64 · 12 locations": how many different places the parsed
 * scenes are set in — the first segment of each heading, as the parser read
 * it. A scene added by hand is not the script's and is not counted, nor is a
 * heading the parser read no place from. Zero means no place was read, which
 * is not "this script has no locations"; the page says nothing then.
 */
export function locationCount(scenes: readonly Pick<Scene, 'location' | 'origin'>[]): number {
  const places = new Set<string>();
  for (const s of scenes) {
    if (s.origin === 'added' || s.location === null) continue;
    const place = s.location.trim();
    if (place !== '') places.add(place);
  }
  return places.size;
}

/* ── what an edit can act on ────────────────────────────────────────────── */

/**
 * Why a scene cannot go into a merge, or null when it can. Read by the gap
 * column's "⇄" and by the merge ticks, so neither offers what cannot work. The
 * API refuses both as well (an omitted scene with 409 scene_omitted, from
 * omittedMergeTargets in routes/scripts.ts); this says why before any request
 * is sent, so keep the two rules in step.
 *
 * - Omitted: the number stays because the schedule references it, and there is
 *   nothing in it. Merged first it would make the merged scene read OMITTED over
 *   its neighbour's real cast and pages; merged second its locked number would
 *   vanish into the first's.
 * - Added by hand: an added scene has no parsed identity, so a merge naming one
 *   cannot resolve and the API refuses it.
 */
export function mergeRefusal(scene: Pick<Scene, 'omitted' | 'origin'>): string | null {
  if (scene.omitted) return 'an omitted scene keeps its number for the schedule and is never merged';
  if (scene.origin === 'added') return 'a scene added by hand cannot be merged; only scenes the parser found can';
  return null;
}

/**
 * Why no scene can be added after this one, or null when one can. The API
 * anchors an added scene to a parsed one and refuses an added anchor
 * (`anchor_not_parsed`); an omitted scene is parsed, so it can be followed.
 */
export function addAfterRefusal(scene: Pick<Scene, 'origin'>): string | null {
  return scene.origin === 'added' ? 'a scene can only be added after a scene the parser found' : null;
}

/**
 * Why this scene cannot be approved, or null when it can. An approval is
 * recorded against the scene's parsed identity, and the API refuses one for a
 * scene added by hand (409 `cannot_approve_added`): it has none yet. A working
 * Approve on such a scene is a button that always fails.
 */
export function approveRefusal(scene: Pick<Scene, 'origin'>): string | null {
  return scene.origin === 'added' ? 'a scene added by hand cannot be approved yet; only scenes the parser found can' : null;
}

/** What the add form says about the number an added scene would get. */
export type AddPreview =
  | { kind: 'number'; displayNumber: string | null }
  | { kind: 'none'; message: string };

/**
 * The server's answer to "what number would this scene get?", read. A refusal
 * is never read as a number: a 409 has no `displayNumber`, and reading its body
 * as one put "will be undefined" in the form. The server's own words are kept.
 */
export function readAddPreview(ok: boolean, status: number, body: unknown): AddPreview {
  const answer = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const number = answer['displayNumber'];
  if (ok && (typeof number === 'string' || number === null)) return { kind: 'number', displayNumber: number };
  const said = answer['message'] ?? answer['error'];
  if (!ok && typeof said === 'string' && said.trim() !== '') return { kind: 'none', message: said };
  return { kind: 'none', message: `the number could not be previewed (${status})` };
}

/**
 * The scene ids a stored operation names that the list on screen no longer
 * has. A parsed scene's id is its ROW id, and a re-parse replaces every row; a
 * request kept for Redo would name scenes that are gone, so it is checked
 * before it is sent again rather than refused by the server with ids nobody
 * can read.
 */
export function missingRefs(
  body: Readonly<Record<string, unknown>>,
  scenes: readonly Pick<Scene, 'id'>[],
): string[] {
  const named: unknown[] = body['kind'] === 'merge' && Array.isArray(body['sceneIds']) ? body['sceneIds']
    : body['kind'] === 'add' ? [body['afterSceneId']]
      : body['kind'] === 'approve' || body['kind'] === 'correct_heading' ? [body['sceneId']]
        : [];
  const here = new Set(scenes.map((s) => s.id));
  return named.filter((id): id is string => typeof id === 'string' && !here.has(id));
}

/* ── undo and redo ──────────────────────────────────────────────────────── */

/**
 * What Undo or Redo would act on, in words, for the button's description:
 * "the merge of scene 3 and scene 4". The scenes are found by the ids the
 * operation named and labelled as their frames label them; a scene the list
 * no longer has is said to be gone rather than given a number it lost.
 */
export function operationName(
  body: Readonly<Record<string, unknown>>,
  scenes: readonly Pick<Scene, 'id' | 'displayNumber' | 'index'>[],
  showNumbers: boolean,
): string {
  const named = (id: unknown): string => {
    const scene = typeof id === 'string' ? scenes.find((s) => s.id === id) : undefined;
    return scene === undefined ? 'a scene no longer in the list' : spokenLabel(frameLabel(scene, showNumbers));
  };
  if (body['kind'] === 'merge' && Array.isArray(body['sceneIds'])) {
    const ids: unknown[] = body['sceneIds'];
    return `the merge of ${ids.map(named).join(' and ')}`;
  }
  if (body['kind'] === 'add') return `the scene added after ${named(body['afterSceneId'])}`;
  if (body['kind'] === 'approve') return `the approval of ${named(body['sceneId'])}`;
  if (body['kind'] === 'correct_heading') return `the heading correction on ${named(body['sceneId'])}`;
  return 'the last change made here';
}

/* ── the contact sheet on paper ─────────────────────────────────────────── */

/**
 * A mark a frame draws whose meaning, on screen, is in a tooltip or in words
 * only a screen reader hears. Paper carries neither, so the printed sheet
 * writes each meaning down.
 */
export interface PrintMark {
  mark: string;
  means: string;
}

/**
 * The key to the marks on a printed sheet: one entry for every mark some frame
 * on it draws, and none for a mark no frame draws. Each test is the one the
 * frame itself makes before drawing the mark (components/SceneCard.tsx), so the
 * key cannot miss a mark or explain one that is not there.
 */
export function printLegend(scenes: readonly Scene[], showNumbers: boolean): PrintMark[] {
  /* An omitted scene draws its label and nothing else. */
  const drawn = scenes.filter((s) => !s.omitted);
  const lengths = new Set(drawn.map((s) => lengthText(s).kind));
  const entries: [boolean, PrintMark][] = [
    [scenes.some((s) => frameLabel(s, showNumbers).ours),
      { mark: '#', means: 'our count: the script prints no scene numbers' }],
    [drawn.some((s) => s.origin === 'added'),
      { mark: 'ADDED', means: 'added by hand, not in the script' }],
    [anyCorrected(drawn),
      { mark: '✎ corrected', means: 'a heading a person corrected; what the script says is printed beside it' }],
    [drawn.some((s) => frameChip(s)?.inherited === true),
      { mark: '↩', means: 'a time carried from the previous scene' }],
    [drawn.some((s) => SCENE_KIND_LABEL[s.sceneKind] !== undefined && s.sceneKind === 'intercut' && s.intercutWith.length > 0),
      { mark: '↔ N', means: 'the intercut also plays at N other places' }],
    [drawn.some((s) => s.revisionMarked),
      { mark: '✳', means: 'a line carries a revision mark' }],
    [drawn.some((s) => formatPages(s)?.printed === false),
      { mark: 'phys.', means: 'a page counted from the start of the file: the script prints no number there' }],
    [lengths.has('measured'),
      { mark: 'meas.', means: 'a length measured from the script’s pages' }],
    [lengths.has('estimated'),
      { mark: 'est.', means: 'a length estimated from the line count: the file gives no page geometry' }],
    [drawn.some((s) => s.characters.some((c) => !c.physicallyPresent)),
      { mark: '◌', means: 'heard, not seen: needs no costume' }],
  ];
  return entries.filter(([shown]) => shown).map(([, entry]) => entry);
}

/**
 * What a printed sheet holds when it is not every frame: how many of how many,
 * and what narrowed them. Null when it is every frame. Said on the paper,
 * because a sheet that silently holds twelve frames reads as a twelve-scene
 * script to whoever it is handed to.
 */
export function printScope(shown: number, total: number, narrowedTo: string | null, query: string): string | null {
  const find = query.trim();
  const why = [
    narrowedTo === null ? null : `the scenes ${narrowedTo} speaks in`,
    find === '' ? null : `matching “${find}”`,
  ].filter((part): part is string => part !== null);
  if (why.length === 0 && shown === total) return null;
  return `${shown} of ${total} frames: ${why.length === 0 ? 'not every frame is on this sheet' : why.join(', ')}`;
}
