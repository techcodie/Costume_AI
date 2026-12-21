/**
 * THE CHARACTERS TAB'S CARD GRID — one card per speaking character.
 *
 * Sir's 10 December Scene Studio opens its Characters tab on a grid: per
 * character a standing, a scene count, a costume count, a money figure and a
 * row of dots across every scene of the script. This file decides every one of
 * those facts, and nothing in it is new:
 *
 *   who, scenes, lines        the parser's cast and cues (`charactersOf`, via
 *                             the costume flow), the same roster the script
 *                             below the grid reads
 *   the dots and their colour the costume flow's cells — costume N of M from
 *                             the breakdown export, by the costume's KEY
 *   standing                  the budget's tier for their costumes, which is a
 *                             fact about the cast (apps/api budget/tiers.ts):
 *                             one scene is incidental, the N most-seen are
 *                             principal where N is on the rate card. Without a
 *                             rate card there is no tier, and none is shown
 *   money                     the budget plan's LINES for their costumes,
 *                             summed. A costume with no lines is unpriced, and
 *                             a sum with unpriced parts is a floor ("≥"), never
 *                             a guess at the rest
 *
 * ── IDENTITY ──
 *
 * A character is their roster key (`cueIdentity`). A dot is addressed by its
 * scene's id and carries the scene's derived key; a costume by its span key.
 * Nothing here is matched by where it sits in a list. The one place a position
 * is used is inside a model this file just built, where cell N was made from
 * scene N in the same call.
 *
 * ── AND WHAT IT CANNOT SEE ──
 *
 * A scene where a character appears without speaking has no cue, so it has no
 * dot. Detecting that from prose is parked (docs/parser-design.md §7); the page
 * says so beside the grid.
 */
import { cueIdentity } from '@costume/screenplay-parser/speech';

import type { Scene } from './api';
import type { PlanView } from './budget-plan';
import type { CostumeFacts } from './character-script';
import { costumeFlow } from './costume-flow';
import { headingLabel, type HeadingCorrection } from './heading-correction';
import { moneyExact } from './money';
import type { FrameLabel } from './scene-frame';
import { breakdownKeyOf } from './scene-keys';

/** The budget's tiers (apps/api/src/budget/tiers.ts COSTUME_TIERS). */
export type Standing = 'principal' | 'supporting' | 'incidental';
const STANDINGS: readonly string[] = ['principal', 'supporting', 'incidental'];

/** What the grid needs from the budget plan, cut down on the server so the browser gets a few numbers. */
export interface PlanFacts {
  /** The plan's currency, or the rate card's; null when neither is set. */
  currency: string | null;
  /** Whose rate card set the principal count. Null with no rate card, and then no tier exists. */
  rateCardSource: 'user' | 'seed' | null;
  costumes: {
    /** The costume's span key — the same key the breakdown export numbers. */
    costumeId: string;
    /** The wearer's roster key, or null for a name the cue rule cannot read. */
    who: string | null;
    tier: Standing | null;
    /** Sum of its plan lines; null when it has none. */
    plannedMinor: number | null;
  }[];
}

export function planFactsFrom(view: PlanView): PlanFacts {
  const lineCurrency = view.costumes.flatMap((c) => c.lines.map((l) => l.currency))[0] ?? null;
  return {
    currency: view.totals.currency ?? lineCurrency,
    rateCardSource: view.rateCard?.source ?? null,
    costumes: view.costumes.map((c) => ({
      costumeId: c.costumeId,
      who: cueIdentity(c.character),
      tier: c.tier !== null && STANDINGS.includes(c.tier) ? c.tier as Standing : null,
      plannedMinor: c.plannedMinor,
    })),
  };
}

/** A character's planned money, and how much of it is known. */
export type Money =
  /** The plan could not be read: UNKNOWN, never "not priced". */
  | { state: 'unread' }
  /** Heard, never seen: nobody dresses a voice. */
  | { state: 'none-needed' }
  /** No plan line on any of their costumes. */
  | { state: 'unpriced'; costumes: number }
  /** Lines on some costumes and not others: the sum is a floor. */
  | { state: 'partial'; minor: number; priced: number; of: number; currency: string }
  /** Lines on every costume. */
  | { state: 'planned'; minor: number; of: number; currency: string };

/** The words a money figure is printed in, and what it counts. One spelling for the card and the script. */
export function moneyWords(money: Money): { text: string; title: string } {
  const before = 'before wastage, contingency and tax';
  switch (money.state) {
    case 'unread':
      return { text: 'plan not read', title: 'The budget plan could not be read, so what is planned is unknown, not nothing.' };
    case 'none-needed':
      return { text: 'no costume', title: 'Heard, not seen: every cue is a voice, so no costume is planned.' };
    case 'unpriced':
      return {
        text: 'not priced yet',
        title: money.costumes === 0
          ? 'No costume of theirs is in the budget plan yet.'
          : `None of their ${money.costumes} costume${money.costumes === 1 ? '' : 's'} has a budget plan line yet.`,
      };
    case 'partial':
      return {
        text: `≥ ${moneyExact(money.minor, money.currency)}`,
        title: `Budget plan lines on ${money.priced} of their ${money.of} costumes, ${before}. `
          + `The other ${money.of - money.priced} have no lines yet, so this is the least it will be.`,
      };
    case 'planned':
      return {
        text: moneyExact(money.minor, money.currency),
        title: `Budget plan lines on all ${money.of} of their costume${money.of === 1 ? '' : 's'}, ${before}.`,
      };
  }
}

/**
 * A costume's colour, by its number: the costume flow's six tones, cycling.
 * The same number is the same colour on the flow, the grid and the strip.
 */
export const COSTUME_TONES = 6;
export function costumeTone(ordinal: number): number {
  return ((ordinal - 1) % COSTUME_TONES) + 1;
}

/** One scene a character has a cue in. */
export interface GridDot {
  /** The scene's id, as the scenes listing and every other view on the page carry it. */
  sceneId: string;
  /** Its derived key (`p:` / `m:` / `a:`), which survives a re-parse. */
  sceneKey: string;
  /** Where it sits in the draft, 0-based — for drawing only, never for finding it. */
  at: number;
  label: FrameLabel;
  slug: string;
  /** The costume's span key, or null when the export has none for them here or could not be read. */
  costumeKey: string | null;
  /** Their Nth costume — our numbering. */
  ordinal: number | null;
  /** A new costume starts here (not their first). */
  starts: boolean;
  /** Every cue of theirs here is (V.O.). */
  voice: boolean;
}

export interface GridCard {
  key: string;
  name: string;
  scenes: number;
  lines: number;
  /** Distinct costumes across their scenes; null when the export could not be read. */
  costumes: number | null;
  heardOnly: boolean;
  standing: Standing | null;
  money: Money;
  dots: GridDot[];
  /** Where their first cue is, for the "script order" sort. */
  firstAt: number;
}

export interface CharacterGridModel {
  cards: GridCard[];
  /** Every scene of the draft: the length of every timeline. */
  sceneCount: number;
  /** The first and last scene's labels, for the timeline's two ends. */
  ends: { first: FrameLabel; last: FrameLabel } | null;
  /** Whose rate card set the standings; null when no standing is shown. */
  rateCardSource: 'user' | 'seed' | null;
}

function moneyFor(
  key: string, heardOnly: boolean, plan: PlanFacts | null,
): Money {
  if (heardOnly) return { state: 'none-needed' };
  if (plan === null) return { state: 'unread' };
  const theirs = plan.costumes.filter((c) => c.who === key);
  const priced = theirs.filter((c) => c.plannedMinor !== null);
  if (priced.length === 0 || plan.currency === null) return { state: 'unpriced', costumes: theirs.length };
  const minor = priced.reduce((n, c) => n + (c.plannedMinor ?? 0), 0);
  return priced.length === theirs.length
    ? { state: 'planned', minor, of: theirs.length, currency: plan.currency }
    : { state: 'partial', minor, priced: priced.length, of: theirs.length, currency: plan.currency };
}

function standingFor(key: string, plan: PlanFacts | null): Standing | null {
  if (plan === null || plan.rateCardSource === null) return null;
  // The tier is the character's, so every costume of theirs carries the same one.
  return plan.costumes.find((c) => c.who === key && c.tier !== null)?.tier ?? null;
}

export function characterGrid(
  scenes: readonly Scene[],
  costumes: CostumeFacts | null,
  plan: PlanFacts | null,
): CharacterGridModel {
  const flow = costumeFlow(scenes, costumes, null);
  const cards = flow.rows.map((row): GridCard => {
    const dots: GridDot[] = [];
    // Cell N was built from scene N by `costumeFlow` in this call.
    row.cells.forEach((cell, at) => {
      const scene = scenes[at];
      const column = flow.columns[at];
      if (cell.kind !== 'in' || scene === undefined || column === undefined) return;
      const costume = row.heardOnly ? null : cell.costume;
      dots.push({
        sceneId: scene.id,
        sceneKey: breakdownKeyOf(scene),
        at,
        label: { text: column.label.text, ours: column.label.ours, missing: false },
        // The heading as the frames show it: a corrected one says so (`headingLabel`).
        slug: headingLabel(scene),
        costumeKey: costume?.key ?? null,
        ordinal: costume?.ordinal ?? null,
        starts: costume !== null && costume.startsHere && costume.ordinal > 1,
        voice: cell.voiceOnly,
      });
    });
    return {
      key: row.key,
      name: row.name,
      scenes: row.scenes,
      lines: row.lines,
      costumes: row.heardOnly ? 0 : row.costumes,
      heardOnly: row.heardOnly,
      standing: standingFor(row.key, plan),
      money: moneyFor(row.key, row.heardOnly, plan),
      dots,
      firstAt: dots[0]?.at ?? Number.MAX_SAFE_INTEGER,
    };
  });
  const first = flow.columns[0];
  const last = flow.columns[flow.columns.length - 1];
  return {
    cards,
    sceneCount: scenes.length,
    ends: first === undefined || last === undefined ? null : {
      first: { text: first.label.text, ours: first.label.ours, missing: false },
      last: { text: last.label.text, ours: last.label.ours, missing: false },
    },
    rateCardSource: plan?.rateCardSource ?? null,
  };
}

export type GridSort = 'scenes' | 'first' | 'name';

/**
 * The cards in the order asked for. `scenes` is the roster's own order (most
 * scenes, then most lines, then first appearance) and is the default; the
 * others break ties the same way, so the order is total and never left to the
 * engine.
 */
export function sortCards(cards: readonly GridCard[], by: GridSort): GridCard[] {
  const roster = new Map(cards.map((c, i) => [c.key, i]));
  const rank = (c: GridCard): number => roster.get(c.key) ?? 0;
  const out = [...cards];
  if (by === 'first') out.sort((a, b) => a.firstAt - b.firstAt || rank(a) - rank(b));
  else if (by === 'name') out.sort((a, b) => a.name.localeCompare(b.name) || rank(a) - rank(b));
  else out.sort((a, b) => rank(a) - rank(b));
  return out;
}

/**
 * How big a dot can be and still leave the scenes apart, from how many scenes
 * share the line. A long script draws thin dots rather than scrolling: the
 * whole film fits the card, which is what makes it a timeline.
 */
export function dotSize(sceneCount: number): number {
  if (sceneCount <= 20) return 12;
  if (sceneCount <= 40) return 9;
  if (sceneCount <= 80) return 6;
  return 4;
}

/* ── places, for the character's script ───────────────────────────────── */

/**
 * A scene's place as its heading prints it: every location segment, INT/EXT
 * and the time left out. `HOUSE › KITCHEN` and `HOUSE › GARDEN` are two places
 * — a costume is planned room by room — and a heading with no location read is
 * no place at all rather than a guessed one.
 *
 * A place a person corrected (✎ Edit scene) is named as corrected — its own
 * place, never folded into the script's, and never the script's unmarked.
 */
export function placeOf(
  scene: Pick<Scene, 'locationParts' | 'location'> & { headingCorrection?: HeadingCorrection | null },
): string | null {
  const fixed = scene.headingCorrection?.location ?? null;
  if (fixed !== null) {
    const fixedParts = fixed.parts.map((p) => p.trim()).filter((p) => p !== '');
    return `${(fixedParts.length > 0 ? fixedParts.join(' › ') : fixed.corrected).toUpperCase()} (corrected)`;
  }
  const parts = scene.locationParts.map((p) => p.trim()).filter((p) => p !== '');
  if (parts.length > 0) return parts.join(' › ').toUpperCase();
  const location = scene.location?.trim() ?? '';
  return location === '' ? null : location.toUpperCase();
}

/** The distinct places of these scenes, in the order they first appear. */
export function placesOf(scenes: readonly (Pick<Scene, 'locationParts' | 'location'> & { headingCorrection?: HeadingCorrection | null })[]): string[] {
  const seen: string[] = [];
  for (const scene of scenes) {
    const place = placeOf(scene);
    if (place !== null && !seen.includes(place)) seen.push(place);
  }
  return seen;
}

/** How many places the sentence names before it says "and N more". */
export const PLACES_NAMED = 6;

/**
 * Sir's "N locations decide the changes…", said as what this product does.
 *
 * His sentence claims the places decide the costume changes. Ours do not: a
 * costume starts where time moves into or out of night, where a heading states
 * a jump, or where a person splits it — never because the place changed. So
 * the places are named as places, and the costumes are said to be ours, with
 * the rule, for the designer to confirm.
 */
export function placesSentence(
  places: readonly string[],
  costumes: number | null,
  heardOnly: boolean,
  /** Scenes left out of the places because every cue of theirs there is a voice. */
  voiceScenes = 0,
): string {
  const named = places.slice(0, PLACES_NAMED).join(' · ');
  const more = places.length > PLACES_NAMED ? ` and ${places.length - PLACES_NAMED} more` : '';
  const left = voiceScenes > 0
    ? ` (${voiceScenes} scene${voiceScenes === 1 ? '' : 's'} where they are only heard left out)`
    : '';
  const where = places.length === 0
    ? `No heading of a scene they are seen in names a place${left}.`
    : `${places.length} place${places.length === 1 ? '' : 's'} in their scenes, as the headings print them${left}: `
      + `${named}${more}.`;
  if (heardOnly) return `${where} Every cue of theirs is a voice, so no costume is planned.`;
  if (costumes === null) return `${where} Their costumes could not be read.`;
  if (costumes === 0) return `${where} No costume is derived for them yet.`;
  return `${where} ${costumes} costume${costumes === 1 ? '' : 's'} in our numbering. A new one starts only where the `
    + 'script gives a reason (time moving into or out of night since their last scene, a jump the heading states, '
    + 'or action that says they change), never because the place changed, so confirm them with the designer.';
}
