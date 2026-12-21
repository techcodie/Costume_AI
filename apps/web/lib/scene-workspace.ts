/**
 * THE SELECTED SCENE'S WORKSPACE — sir's main Scenes screen (10 December 2026:
 * a player card beside "Costume brief | Scene intelligence | ✦ Look studio",
 * then a budget overview), computed from data the product already has.
 *
 * Pure. Every input is a payload the API already serves, read by the studio:
 *
 *   the scene           the parser's: heading, INT/EXT, time, who speaks
 *   the export          the breakdown export — each scene's costumes (span id,
 *                       "costume N of M", where it starts, §5's question), its
 *                       story day with how it was arrived at. The numbering the
 *                       costume plot prints, never re-derived here.
 *   the costume views   the budget payload's costumes — each garment's colour
 *                       as the SERVER resolved it, and who chose it
 *   the plan            the budget plan — a costume's planned lines, or the
 *                       rate-card figure standing in for it
 *
 * Nothing is matched by position. Scenes by id, costumes by span id, people by
 * roster key.
 *
 * ── MONEY PER SCENE: A RULE, AND IT SAYS SO ──
 *
 * A costume is made once and worn across scenes, so a scene has no cost of its
 * own (the audit's Parked item 10). The client asked to see one anyway, and the
 * owner's side decided to show it, labelled: each costume's figure SPREAD
 * EVENLY over the scenes it is worn in — a rule, not a quote. A scene's figure
 * is the sum of those shares, and "≥" when a costume in it has no figure.
 */
import { characterFraming, cueIdentity, type Framing } from '@costume/screenplay-parser/speech';

import type { CostumeView, Scene } from './api';
import type { ExportCostume, ExportScene } from './breakdown-export';
import type { PlanCostume, PlanLine, PlanView } from './budget-plan';

/* ── money ──────────────────────────────────────────────────────────────── */

/** The rule, in the words the screen prints wherever a share appears. */
export const SHARE_RULE = 'spread evenly over the scenes it is worn in — a rule, not a quote';

/**
 * WHERE A COSTUME'S FIGURE COMES FROM — the same precedence the budget plan's
 * own projection uses (routes/budget-plan.ts): its planned lines when it has
 * any; else the rate card's tier figure, in the plan's currency; else nothing.
 * `example` is the rate card that came with the product, not this
 * production's — said wherever such a figure is shown.
 */
export type CostumeMoney =
  | { kind: 'planned'; minor: number; currency: string; lines: PlanLine[] }
  | { kind: 'rate-card'; minor: number; currency: string; example: boolean }
  | { kind: 'unpriced' };

export function costumeMoney(planned: PlanCostume | undefined, plan: PlanView | null): CostumeMoney {
  const currency = plan?.totals.currency ?? null;
  if (planned === undefined || currency === null) return { kind: 'unpriced' };
  if (planned.plannedMinor !== null) return { kind: 'planned', minor: planned.plannedMinor, currency, lines: planned.lines };
  if (planned.rateCardEstimateMinor !== null) {
    return { kind: 'rate-card', minor: planned.rateCardEstimateMinor, currency, example: plan?.rateCard?.source === 'seed' };
  }
  return { kind: 'unpriced' };
}

/** One costume's share of one scene: its figure over the scenes it is worn in. Null when it has no figure. */
export function shareOf(money: CostumeMoney, sceneCount: number): number | null {
  if (money.kind === 'unpriced') return null;
  // A span always covers the scene it is listed on, so a count below one is the export contradicting itself.
  if (sceneCount < 1) throw new Error(`impossible: a costume listed on a scene spans ${sceneCount} scenes`);
  /* Rounded DOWN, as the costume workspace's own per-scene allocation is (BudgetPanel): the shares never add up
     to more than the figure they were cut from. */
  return Math.floor(money.minor / sceneCount);
}

export interface SceneMoney {
  /** The sum of the shares that have a figure, in minor units. */
  minor: number;
  currency: string | null;
  priced: number;
  unpriced: number;
  /** Some costume has no figure, so the total can only grow: drawn "≥". */
  atLeast: boolean;
  /** Some share came from the example rate card. */
  example: boolean;
}

export function sceneMoney(slides: readonly Pick<Slide, 'costume' | 'money' | 'shareMinor'>[]): SceneMoney {
  let minor = 0;
  let priced = 0;
  let unpriced = 0;
  let currency: string | null = null;
  let example = false;
  for (const s of slides) {
    // No costume derived on them here: nothing to price, and no reason to call the total incomplete.
    if (s.costume === null) continue;
    if (s.money.kind === 'unpriced' || s.shareMinor === null) { unpriced += 1; continue; }
    priced += 1;
    minor += s.shareMinor;
    currency = s.money.currency;
    if (s.money.kind === 'rate-card' && s.money.example) example = true;
  }
  return { minor, currency, priced, unpriced, atLeast: unpriced > 0 && priced > 0, example };
}

/* ── one slide per speaking character ───────────────────────────────────── */

/** One garment as the slide draws it: the server's colour, and who decided it. */
export interface GarmentRow {
  item: string;
  /** The swatch, as the SERVER resolved it — null where it resolved none. */
  hex: string | null;
  colourWord: string | null;
  /** The script's own words for it, and the words chosen for it since. */
  words: { word: string; from: 'script' | 'chosen' }[];
  /** Who chose the chosen words: the model's proposal, or a person. Null when nothing is chosen. */
  chosenBy: 'model' | 'person' | null;
  layer: string | null;
}

export interface Slide {
  /** The roster key — the identity every page matches a person on. */
  rosterKey: string;
  /** The cue as the parser printed it. */
  name: string;
  /**
   * Seen speaking here, or only heard from outside the frame — both are in the
   * scene and both wear a costume. Never `voice`: a voice is not a slide.
   */
  framing: Exclude<Framing, 'voice'>;
  /** Their costume here, from the export; null when the derivation put none on them here. */
  costume: ExportCostume | null;
  garments: GarmentRow[];
  money: CostumeMoney;
  /** This costume's share of this scene, by SHARE_RULE; null when it has no figure. */
  shareMinor: number | null;
}

function garmentRows(costume: ExportCostume, view: CostumeView | undefined): GarmentRow[] {
  /*
   * The budget payload's garments when it has this costume — it carries each
   * colour as the server resolved it. Otherwise the export's own, by word.
   */
  if (view !== undefined && view.garments.length > 0) {
    return view.garments.map((g) => ({
      item: g.item,
      hex: g.render?.hex ?? null,
      colourWord: g.render?.colourWord ?? null,
      words: [
        ...(g.specified ?? []).map((a) => ({ word: a.word, from: 'script' as const })),
        ...(g.chosen ?? []).map((a) => ({ word: a.word, from: 'chosen' as const })),
      ],
      chosenBy: g.chosenSource === 'proposed' ? 'model' : g.chosenSource === 'user_edited' ? 'person' : null,
      layer: g.layer ?? null,
    }));
  }
  return costume.garments.map((g) => ({
    item: g.item,
    hex: null,
    colourWord: null,
    words: [
      ...g.specified.map((a) => ({ word: a.word, from: 'script' as const })),
      ...g.chosen.map((a) => ({ word: a.word, from: 'chosen' as const })),
    ],
    chosenBy: null,
    layer: null,
  }));
}

export interface SceneCast {
  slides: Slide[];
  /** Heard, not seen, in this scene: no costume is needed for them here. */
  voiceOnly: string[];
}

/**
 * The people in this scene who speak — on camera or heard off-screen — each
 * with the costume they wear here. Voices are listed apart: nobody dresses a
 * voice.
 */
export function sceneCast(
  scene: Pick<Scene, 'characters' | 'bodyElements'>,
  exported: Pick<ExportScene, 'costumes'> | undefined,
  views: ReadonlyMap<string, CostumeView>,
  plan: PlanView | null,
): SceneCast {
  const planned = new Map((plan?.costumes ?? []).map((c) => [c.costumeId, c] as const));
  const costumeOf = new Map<string, ExportCostume>();
  for (const c of exported?.costumes ?? []) {
    const who = cueIdentity(c.character);
    if (who !== null && !costumeOf.has(who)) costumeOf.set(who, c);
  }
  const seen = new Set<string>();
  const slides: Slide[] = [];
  const voiceOnly: string[] = [];
  /*
   * One cue in the scene is enough to be in it: (V.O.) on one line and present on another is present. And one
   * cue SEEN is enough to be on camera: (O.S.) on one line and seen on another is on camera.
   */
  const framed = new Map<string, Exclude<Framing, 'voice'>>();
  for (const c of scene.characters) {
    if (!c.physicallyPresent) continue;
    const key = cueIdentity(c.cue) ?? c.cue;
    const f = characterFraming(scene.bodyElements, c);
    if (f === 'voice') throw new Error(`impossible: ${key} is physically present and framed as a voice`);
    const was = framed.get(key);
    if (was === undefined || f === 'on-camera' || (f === 'off-screen' && was === 'unread')) framed.set(key, f);
  }
  for (const c of scene.characters) {
    const key = cueIdentity(c.cue) ?? c.cue;
    if (seen.has(key)) continue;
    seen.add(key);
    const framing = framed.get(key);
    if (framing === undefined) { voiceOnly.push(c.cue); continue; }
    const costume = costumeOf.get(key) ?? null;
    const money = costume === null ? { kind: 'unpriced' as const } : costumeMoney(planned.get(costume.key), plan);
    slides.push({
      rosterKey: key,
      name: c.cue,
      framing,
      costume,
      garments: costume === null ? [] : garmentRows(costume, views.get(costume.key)),
      money,
      shareMinor: costume === null ? null : shareOf(money, costume.sceneCount),
    });
  }
  return { slides, voiceOnly };
}

/**
 * Who speaks in a scene, counted by how each is shown: `2 on camera · 1 heard
 * off-screen · 1 voice only`. A count of zero is printed only for "on camera",
 * which leads; the others appear when there is somebody to count.
 */
export function castCountText(cast: SceneCast): string {
  const n = (f: Exclude<Framing, 'voice'>): number => cast.slides.filter((s) => s.framing === f).length;
  const parts = [`${n('on-camera')} on camera`];
  if (n('off-screen') > 0) parts.push(`${n('off-screen')} heard off-screen`);
  if (n('unread') > 0) parts.push(`${n('unread')} in the scene, framing not read`);
  if (cast.voiceOnly.length > 0) parts.push(`${cast.voiceOnly.length} voice only`);
  return parts.join(' · ');
}

/* ── continuity risk, by named rules ────────────────────────────────────── */

export type RiskRule = 'change-starts-here' | 'crosses-a-day-here';

/** The rules, in the words the screen prints under the figure. */
export const RISK_RULES: Record<RiskRule, string> = {
  'change-starts-here': '+1 for each character in costume here, on camera or heard off-screen, whose costume change starts in this scene',
  'crosses-a-day-here': '+1 for each character in costume here, on camera or heard off-screen, still in a costume they wore on an earlier story day',
};

export interface RiskHit { rule: RiskRule; who: string; says: string }

/**
 * Continuity risk for one scene, as a count of named rules — never a word like
 * "high", which would be a threshold somebody picked. Story days are the
 * export's; a scene or a predecessor with no day fixed cannot cross one.
 */
export function continuityRisk(sceneId: string, exported: readonly ExportScene[], cast: SceneCast): RiskHit[] {
  const at = exported.findIndex((s) => s.id === sceneId);
  const here = exported[at];
  if (here === undefined) return [];
  const hits: RiskHit[] = [];
  for (const slide of cast.slides) {
    const costume = slide.costume;
    if (costume === null) continue;
    if (costume.isFirstScene && costume.ordinal > 1) {
      hits.push({ rule: 'change-starts-here', who: slide.name, says: `${slide.name} changes into costume ${costume.ordinal} of ${costume.ofTotal} here` });
    }
    if (costume.isFirstScene || here.storyDay === null) continue;
    /* The scene before this one IN THE SAME COSTUME, by span id. */
    let before: ExportScene | undefined;
    for (let i = at - 1; i >= 0; i -= 1) {
      const s = exported[i];
      if (s !== undefined && s.costumes.some((c) => c.key === costume.key)) { before = s; break; }
    }
    if (before?.storyDay == null || before.storyDay.index === here.storyDay.index) continue;
    hits.push({
      rule: 'crosses-a-day-here',
      who: slide.name,
      says: `${slide.name} wore costume ${costume.ordinal} on Day ${before.storyDay.index} and is still in it here, on Day ${here.storyDay.index}`,
    });
  }
  return hits;
}

/* ── the budget overview ────────────────────────────────────────────────── */

export type BudgetMode = 'characters' | 'costumes' | 'scenes';

export interface Slice { key: string; label: string; minor: number }

export interface Breakdown {
  slices: Slice[];
  /** The sum of every slice, "Others" included. */
  totalMinor: number;
  currency: string | null;
  /** Costumes with no figure: left out of the chart, and counted. */
  unpriced: number;
  example: boolean;
}

/** The biggest few, then one "Others" — a chart of 25 characters is a legend nobody reads. */
export const SLICES_SHOWN = 5;

function topWithOthers(rows: Slice[]): Slice[] {
  const sorted = [...rows].sort((a, b) => b.minor - a.minor || a.label.localeCompare(b.label));
  if (sorted.length <= SLICES_SHOWN + 1) return sorted;
  const rest = sorted.slice(SLICES_SHOWN);
  return [...sorted.slice(0, SLICES_SHOWN), { key: 'others', label: `Others (${rest.length})`, minor: rest.reduce((n, r) => n + r.minor, 0) }];
}

/**
 * The money by character, by costume, or by scene (the share rule). Every
 * mode is read from the same per-costume figures, so the three cannot
 * disagree about a costume.
 */
export function budgetBreakdown(
  mode: BudgetMode,
  plan: PlanView | null,
  exported: readonly ExportScene[],
  sceneLabel: (sceneId: string) => string,
): Breakdown {
  const currency = plan?.totals.currency ?? null;
  const ordinal = new Map<string, ExportCostume>();
  for (const s of exported) for (const c of s.costumes) if (!ordinal.has(c.key)) ordinal.set(c.key, c);
  let unpriced = 0;
  let example = false;
  const priced: { costume: PlanCostume; minor: number }[] = [];
  for (const c of plan?.costumes ?? []) {
    const money = costumeMoney(c, plan);
    if (money.kind === 'unpriced') { unpriced += 1; continue; }
    if (money.kind === 'rate-card' && money.example) example = true;
    priced.push({ costume: c, minor: money.minor });
  }
  let rows: Slice[];
  if (mode === 'characters') {
    const by = new Map<string, Slice>();
    for (const p of priced) {
      const key = cueIdentity(p.costume.character) ?? p.costume.character;
      const was = by.get(key);
      by.set(key, { key, label: was?.label ?? p.costume.character, minor: (was?.minor ?? 0) + p.minor });
    }
    rows = [...by.values()];
  } else if (mode === 'costumes') {
    rows = priced.map((p) => {
      const n = ordinal.get(p.costume.costumeId);
      return {
        key: p.costume.costumeId,
        label: n === undefined ? `${p.costume.character} · a costume` : `${p.costume.character} · costume ${n.ordinal}`,
        minor: p.minor,
      };
    });
  } else {
    const minorOf = new Map(priced.map((p) => [p.costume.costumeId, p.minor] as const));
    rows = [];
    for (const s of exported) {
      /* The same people the scene's own figure counts: those in the scene, seen or off-screen. A voice wears nothing. */
      const onCamera = new Set(s.cast.map((c) => cueIdentity(c.name) ?? c.name));
      let minor = 0;
      for (const c of s.costumes) {
        if (!onCamera.has(cueIdentity(c.character) ?? c.character)) continue;
        const m = minorOf.get(c.key);
        if (m !== undefined) minor += Math.floor(m / Math.max(1, c.sceneCount));
      }
      if (minor > 0) rows.push({ key: s.id, label: sceneLabel(s.id), minor });
    }
  }
  const slices = topWithOthers(rows);
  return { slices, totalMinor: slices.reduce((n, s) => n + s.minor, 0), currency, unpriced, example };
}
