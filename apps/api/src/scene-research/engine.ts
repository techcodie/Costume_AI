/**
 * SCENE RESEARCH — THE ENGINE (the teacher's `analyse`, `checks`, `suggest`, `clues`, `sceneJobs`, his brain
 * formulas and his saturation arcs, from "Scene Research · Content Studio", 3 December 2026). Pure functions.
 *
 * A FAITHFUL PORT, WITH ONE CHANGE EVERYWHERE: an input nobody has set is NULL, never a default.
 *
 * His file runs on a sample film where every scene has a tension, a set colour, a focal character and a coloured
 * look for everyone. A real production starts with none of that, and the tempting port — read a missing tension
 * as 0, a missing colour as grey, the first character as focal — would print confident figures about a film
 * nobody has described. So every figure is computed from what is set, or is null and says what it needs
 * (`needs`); a check that cannot run is listed in `notChecked` with its reasons — counted, never dropped.
 *
 * Where his logic is an OR (a tense scene is fine if contrast OR saturation OR structure carries it), the port is
 * three-valued: one known TRUE part decides it, an unknown part with no TRUE beside it leaves it unchecked.
 *
 * The brain figures are his "transparent planning heuristics, not predictions": his formulas, unchanged, shown
 * on the page beside each number.
 *
 * Not ported: his "Hero stands out from the group" check. It runs on a character his sample marks as a crowd
 * ("SOLDIERS", role Group); the script does not mark a character as a group, and guessing one from a plural cue
 * would be a model's job done by a regex.
 */
import {
  DIALOGUE_LOAD, EMOTIONS, REGION_KEYS, SAT_MAX, SAT_MIN, SHAPES, SKIN,
  type DialogueLevel, type EmotionKey, type IntentKey, type RegionKey, type ShapeKey, type Silhouette,
} from './vocab.js';

/* ── colour, as he computes it ─────────────────────────────────────────────── */

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1–21. */
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function toHsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let s = 0;
  let h = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

export function fromHsl(hIn: number, s: number, l: number): string {
  const h = ((hIn % 360) + 360) % 360;
  const k = (n: number): number => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
}

const clamp = (v: number, a = 0, b = 100): number => Math.max(a, Math.min(b, v));
const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

/** His hueCount: distinct hue families (40° buckets) among the colours that read as colour at all. */
export function hueCount(colours: readonly string[]): number {
  const s = new Set<number>();
  for (const c of colours) {
    const o = toHsl(c);
    if (o.s > 0.15 && o.l > 0.12 && o.l < 0.92) s.add(Math.round(o.h / 40) % 9);
  }
  return s.size;
}

/* ── what the engine reads ─────────────────────────────────────────────────── */

export interface SceneInput {
  light: string | null;
  setColour: string | null;
  tension: number | null;
  action: number | null;
  dialogue: DialogueLevel | null;
  emotion: EmotionKey | null;
  intent: IntentKey | null;
  focalCharacterId: string | null;
  drama: string | null;
  takeaway: string | null;
  pixarStage: number | null;
  statement: { who: string | null; what: string | null; why: string | null };
}

export const EMPTY_INPUT: SceneInput = {
  light: null, setColour: null, tension: null, action: null, dialogue: null, emotion: null, intent: null,
  focalCharacterId: null, drama: null, takeaway: null, pixarStage: null, statement: { who: null, what: null, why: null },
};

export interface EngineScene {
  key: string;
  /** The parser's resolved time of day ("NIGHT"), or null. */
  timeOfDay: string | null;
  /** Who is on screen (physically present), by character id. */
  cast: readonly { id: string; name: string }[];
  /** characterId → the change key of the costume they wear here; null: no costume derived for them here. */
  looks: ReadonlyMap<string, string | null>;
  /** The level the script's dialogue count gives; null for a scene the script does not have (an added one). */
  dialogueFromScript: DialogueLevel | null;
  input: SceneInput;
}

export interface EngineLook {
  characterId: string;
  name: string;
  colour: string | null;
  accent: string | null;
  silhouette: Silhouette | null;
  texture: number | null;
  motif: string | null;
  fabric: string | null;
}

export interface EngineStory {
  hingeKey: string | null;
  endingKey: string | null;
  altEndingKey: string | null;
  shape: ShapeKey | null;
  culture: 'global' | 'india';
}

export interface EngineFilm {
  /** In document order. */
  scenes: readonly EngineScene[];
  /** change key → the costume as the team derived it, with what the designer said about it. A costume nobody described has all-null attributes. */
  looks: ReadonlyMap<string, EngineLook>;
  /** characterId → 1–6, or null when not set. */
  skin: ReadonlyMap<string, number | null>;
  story: EngineStory;
}

/* ── what the engine says (the contract's shapes) ─────────────────────────── */

export interface SrCheck { id: string; status: 'ok' | 'warn' | 'info'; title: string; detail: string; law: string; fix: string | null }
export interface SceneAnalysis {
  brain: Record<RegionKey, number | null>;
  needs: Record<RegionKey, string[]>;
  focalContrastToSet: number | null;
  focalContrastToSkin: number | null;
  hues: number | null;
  saturation: number | null;
  accents: number | null;
  saliency: { characterId: string; score: number }[];
  checks: SrCheck[];
  notChecked: { id: string; title: string; needs: string[] }[];
  jobs: { title: string; why: string }[];
  score: number | null;
}
export interface SrClue { motif: string; ownerId: string; setups: number; status: 'clue' | 'setup' | 'noise' }
export interface FilmAnalysis {
  arcMatch: number | null;
  actualSaturation: Record<string, number | null>;
  targetSaturation: Record<string, number> | null;
  clues: SrClue[] | null;
  cluesAlt: SrClue[] | null;
}
export interface SrSuggestion { role: 'Base' | 'Support' | 'Neutral' | 'Accent' | 'Collar'; hex: string; why: string }

/* ── reading one scene, with what is missing said ─────────────────────────── */

type Need = (what: string) => void;

/** Runs `fn`; if it asked for anything missing, the value is null and the needs are returned. */
function measure<T>(fn: (need: Need) => T | null): { value: T | null; needs: string[] } {
  const needs: string[] = [];
  const need: Need = (what) => { if (!needs.includes(what)) needs.push(what); };
  const value = fn(need);
  /* JSON writes NaN and Infinity as null, which would reach the page as "not set" with nothing needed: a hole that
     says nothing. Every figure here is finite for valid inputs, so a non-finite one is a broken invariant. */
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`impossible: a figure came out ${value}`);
  return needs.length > 0 || value === null ? { value: null, needs } : { value, needs };
}

/**
 * Where the story's hinge or ending is in THIS draft. A key nobody set is `null`; a key set to a scene this draft does
 * not have (a re-parse rewrote it, or it was chosen on another draft) is `gone`. Gone is UNKNOWN, never "not this
 * scene": read as false it would tell every scene it is not the hinge, and the checks and jobs that hang on the
 * hinge would quietly stop asking.
 */
function storyRef(film: EngineFilm, which: 'hinge' | 'ending'): { key: string | null; gone: boolean } {
  const key = which === 'hinge' ? film.story.hingeKey : film.story.endingKey;
  return { key, gone: key !== null && !film.scenes.some((s) => s.key === key) };
}
function storyNeed(film: EngineFilm, which: 'hinge' | 'ending'): string {
  return storyRef(film, which).gone ? `the ${which} scene (the one chosen is not in this draft)` : `the ${which} scene`;
}

interface Worn { id: string; name: string; key: string | null; look: EngineLook | undefined }

class SceneReader {
  readonly worn: Worn[];
  constructor(readonly film: EngineFilm, readonly scene: EngineScene, readonly at: number) {
    this.worn = scene.cast.map((c) => {
      const key = scene.looks.get(c.id) ?? null;
      return { id: c.id, name: c.name, key, look: key === null ? undefined : film.looks.get(key) };
    });
  }
  get input(): SceneInput { return this.scene.input; }

  tension(need: Need): number | null {
    if (this.input.tension === null) { need('tension'); return null; }
    return this.input.tension;
  }
  action(need: Need): number | null {
    if (this.input.action === null) { need('physical action'); return null; }
    return this.input.action;
  }
  dialogueLevel(need: Need): DialogueLevel | null {
    const level = this.input.dialogue ?? this.scene.dialogueFromScript;
    if (level === null) need('the dialogue level');
    return level;
  }
  dialogue(need: Need): number | null {
    const level = this.dialogueLevel(need);
    return level === null ? null : DIALOGUE_LOAD[level];
  }
  setColour(need: Need): string | null {
    if (this.input.setColour === null) need('the set colour');
    return this.input.setColour;
  }
  /** Someone must be on screen for anything about garments to mean anything. */
  private onScreen(need: Need): boolean {
    if (this.worn.length === 0) { need('someone on screen'); return false; }
    return true;
  }
  /** Every on-screen character's costume, described: null if any is missing (named). */
  described(need: Need): { w: Worn; look: EngineLook }[] | null {
    if (!this.onScreen(need)) return null;
    let ok = true;
    const out: { w: Worn; look: EngineLook }[] = [];
    for (const w of this.worn) {
      if (w.key === null || w.look === undefined) { need(`a costume for ${w.name}`); ok = false; continue; }
      if (w.look.colour === null) { need(`${w.name}'s costume colour`); ok = false; continue; }
      out.push({ w, look: w.look });
    }
    return ok ? out : null;
  }
  colours(need: Need): string[] | null {
    const d = this.described(need);
    return d === null ? null : d.map((x) => x.look.colour ?? '');
  }
  /** Accents of every on-screen costume; a described costume with no accent has none. */
  accents(need: Need): string[] | null {
    const d = this.described(need);
    return d === null ? null : d.flatMap((x) => (x.look.accent === null ? [] : [x.look.accent]));
  }
  textures(need: Need): number[] | null {
    const d = this.described(need);
    if (d === null) return null;
    let ok = true;
    const out: number[] = [];
    for (const x of d) {
      if (x.look.texture === null) { need(`${x.w.name}'s costume texture`); ok = false; } else out.push(x.look.texture);
    }
    return ok ? out : null;
  }
  focal(need: Need): Worn | null {
    const id = this.input.focalCharacterId;
    if (id === null) { need('the focal character'); return null; }
    const w = this.worn.find((x) => x.id === id);
    /* Set, but to someone not on screen here now (the cast changed under it): say so, rather than "not set". */
    if (w === undefined) { need('a focal character on screen here (the one chosen is not in this scene)'); return null; }
    return w;
  }
  focalLook(need: Need): { w: Worn; look: EngineLook; colour: string } | null {
    const w = this.focal(need);
    if (w === null) return null;
    if (w.key === null || w.look === undefined) { need(`a costume for ${w.name}`); return null; }
    if (w.look.colour === null) { need(`${w.name}'s costume colour`); return null; }
    return { w, look: w.look, colour: w.look.colour };
  }
  skinOf(w: { id: string; name: string }, need: Need): string | null {
    const tone = this.film.skin.get(w.id) ?? null;
    if (tone === null) { need(`${w.name}'s skin tone`); return null; }
    const hex = SKIN[tone - 1];
    /* 0157 keeps a tone to 1–6; anything else would be a null with no reason given. */
    if (hex === undefined) throw new Error(`impossible: skin tone ${tone} is off the six-step scale`);
    return hex;
  }
  /** Whether this scene is the hinge, or the ending: null when it cannot be told (not set, or set to a scene this draft does not have). */
  is(which: 'hinge' | 'ending'): boolean | null {
    const { key, gone } = storyRef(this.film, which);
    return key === null || gone ? null : key === this.scene.key;
  }
  pivot(need: Need): boolean | null {
    const h = this.is('hinge');
    const e = this.is('ending');
    if (h === true || e === true) return true;
    if (h === null) need(storyNeed(this.film, 'hinge'));
    if (e === null) need(storyNeed(this.film, 'ending'));
    return h === null || e === null ? null : false;
  }
}

/* ── his analyse() ─────────────────────────────────────────────────────────── */

const ANGLE: Readonly<Record<Silhouette, number>> = { structured: 1, fitted: 0.6, oversized: 0.3, flowing: 0.2 };

function redOf(hex: string | null): number {
  if (hex === null) return 0;
  const o = toHsl(hex);
  const d = Math.min(o.h, 360 - o.h);
  return d < 28 ? o.s : 0;
}

function motifsIn(film: EngineFilm, scene: EngineScene): string[] {
  const out: string[] = [];
  for (const c of scene.cast) {
    const key = scene.looks.get(c.id) ?? null;
    const m = key === null ? null : film.looks.get(key)?.motif ?? null;
    if (m !== null) out.push(m);
  }
  return out;
}

export function analyseScene(film: EngineFilm, at: number): SceneAnalysis {
  const scene = film.scenes[at];
  if (scene === undefined) throw new Error(`impossible: no scene at ${at}`);
  const r = new SceneReader(film, scene, at);
  const n = r.worn.length;

  const crf = measure((need) => {
    const f = r.focalLook(need);
    const bg = r.setColour(need);
    return f === null || bg === null ? null : contrastRatio(f.colour, bg);
  });
  const faceCr = measure((need) => {
    const f = r.focalLook(need);
    if (f === null) return null;
    const skin = r.skinOf(f.w, need);
    return skin === null ? null : contrastRatio(f.colour, skin);
  });
  const hues = measure((need) => {
    const cols = r.colours(need);
    const accs = r.accents(need);
    return cols === null || accs === null ? null : hueCount([...cols, ...accs]);
  });
  const sat = measure((need) => {
    const cols = r.colours(need);
    return cols === null ? null : mean(cols.map((c) => toHsl(c).s));
  });
  const accents = measure((need) => r.accents(need)?.length ?? null);
  const tex = measure((need) => {
    const t = r.textures(need);
    return t === null ? null : mean(t) / 10;
  });

  /* His brain formulas (FORM), unchanged. */
  const brain = {} as Record<RegionKey, number | null>;
  const needs = {} as Record<RegionKey, string[]>;
  const region = (k: RegionKey, fn: (need: Need) => number | null): void => {
    const m = measure(fn);
    brain[k] = m.value === null ? null : Math.round(clamp(m.value) * 10) / 10;
    needs[k] = m.needs;
  };
  const take = <T>(m: { value: T | null; needs: string[] }, need: Need): T | null => {
    for (const x of m.needs) need(x);
    return m.value;
  };
  region('pfc', (need) => {
    const h = take(hues, need); const d = r.dialogue(need); const t = take(tex, need);
    return h === null || d === null || t === null ? null : 100 * (0.35 * Math.min(h, 5) / 5 + 0.25 * Math.min(n, 6) / 6 + 0.25 * d + 0.15 * t);
  });
  region('visual', (need) => {
    const c = take(crf, need); const s = take(sat, need); const h = take(hues, need);
    return c === null || s === null || h === null ? null
      : 100 * (0.45 * clamp(c / 6, 0, 1) + 0.30 * Math.min(s * 2.2, 1) + 0.25 * Math.min(h, 5) / 5);
  });
  region('face', (need) => {
    const d = r.dialogue(need); const f = take(faceCr, need);
    return d === null || f === null ? null : 100 * (0.5 * d + 0.3 * (n <= 3 ? 1 : 0.5) + 0.2 * Math.min(f, 4) / 4);
  });
  region('amyg', (need) => {
    const t = r.tension(need);
    const f = r.focalLook(need);
    const accs = r.accents(need);
    if (t === null || f === null || accs === null) return null;
    if (f.look.silhouette === null) { need(`${f.w.name}'s costume silhouette`); return null; }
    const red = Math.max(redOf(f.colour), ...accs.map((a) => redOf(a)));
    return 100 * (0.55 * (t / 10) + 0.25 * Math.min(red * 1.5, 1) + 0.2 * ANGLE[f.look.silhouette]);
  });
  region('reward', (need) => {
    const t = r.tension(need);
    const payoff = r.pivot(need);
    const nov = novelty(r, need);
    return t === null || payoff === null || nov === null ? null : 100 * (0.5 * nov + 0.3 * (payoff ? 1 : 0) + 0.2 * (t / 10));
  });
  region('hippo', (need) => {
    const d = r.described(need);
    if (d === null) return null;
    const mine = d.flatMap((x) => (x.look.motif === null ? [] : [x.look.motif]));
    if (mine.length === 0) return 100 * 0.15;
    const others = film.scenes.filter((_, i) => i !== at);
    return 100 * mean(mine.map((m) => Math.min(1, others.filter((s) => motifsIn(film, s).includes(m)).length / 4)));
  });
  region('sensory', (need) => {
    const a = r.action(need); const t = take(tex, need);
    return a === null || t === null ? null : 100 * (0.5 * (a / 10) + 0.5 * t);
  });
  region('lang', (need) => {
    const d = r.dialogue(need);
    return d === null ? null : 100 * d * (0.75 + 0.25 * Math.min(n, 4) / 4);
  });
  for (const k of REGION_KEYS) { brain[k] ??= null; needs[k] ??= []; }

  const saliency = saliencyOf(r);
  const { checks, notChecked } = checksOf(r, { crf, faceCr, hues, sat, accents });
  const runnable = checks.filter((c) => c.status !== 'info');
  return {
    brain, needs,
    focalContrastToSet: crf.value === null ? null : round1(crf.value),
    focalContrastToSkin: faceCr.value === null ? null : round1(faceCr.value),
    hues: hues.value,
    saturation: sat.value === null ? null : Math.round(sat.value * 1000) / 1000,
    accents: accents.value,
    saliency,
    checks,
    notChecked,
    jobs: jobsOf(r),
    score: runnable.length === 0 ? null : runnable.filter((c) => c.status === 'ok').length / runnable.length,
  };
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** His novelty: the share of the people here whose look differs from the scene before. */
function novelty(r: SceneReader, need: Need): number | null {
  if (r.worn.length === 0) { need('someone on screen'); return null; }
  const prev = r.film.scenes[r.at - 1];
  if (prev === undefined) return 1;
  let changed = 0;
  let ok = true;
  for (const w of r.worn) {
    if (w.key === null) { need(`a costume for ${w.name}`); ok = false; continue; }
    if (!prev.looks.has(w.id)) { changed += 1; continue; }
    const before = prev.looks.get(w.id) ?? null;
    if (before === null) { need(`a costume for ${w.name} in the scene before`); ok = false; continue; }
    if (before !== w.key) changed += 1;
  }
  return ok ? changed / r.worn.length : null;
}

/** His saliency: contrast with the set, saturation, accent, and a bonus for the focal character. */
function saliencyOf(r: SceneReader): { characterId: string; score: number }[] {
  const m = measure((need) => {
    const bg = r.setColour(need);
    const d = r.described(need);
    if (bg === null || d === null) return null;
    const focalId = r.input.focalCharacterId;
    return d.map(({ w, look }) => {
      const g = toHsl(look.colour ?? '');
      const a = look.accent === null ? null : toHsl(look.accent);
      const s = 0.35 * clamp(contrastRatio(look.colour ?? '', bg) / 6, 0, 1) + 0.25 * Math.min(g.s * 2, 1)
        + 0.25 * (a === null ? 0 : Math.min(a.s * 1.6, 1)) + 0.15 * (w.id === focalId ? 1 : 0);
      return { characterId: w.id, score: Math.round(s * 1000) / 1000 };
    }).sort((p, q) => q.score - p.score);
  });
  return m.value ?? [];
}

/* ── his checks() ─────────────────────────────────────────────────────────── */

interface Measured { crf: { value: number | null; needs: string[] }; faceCr: { value: number | null; needs: string[] }; hues: { value: number | null; needs: string[] };
  sat: { value: number | null; needs: string[] }; accents: { value: number | null; needs: string[] } }

function checksOf(r: SceneReader, m: Measured): { checks: SrCheck[]; notChecked: { id: string; title: string; needs: string[] }[] } {
  const checks: SrCheck[] = [];
  const notChecked: { id: string; title: string; needs: string[] }[] = [];
  const add = (id: string, status: SrCheck['status'], title: string, detail: string, law: string, fix: string | null = null): void => {
    checks.push({ id, status, title, detail, law, fix });
  };
  const skip = (id: string, title: string, needs: string[]): void => { notChecked.push({ id, title, needs }); };
  const focalName = ((): string | null => {
    const id = r.input.focalCharacterId;
    return r.worn.find((w) => w.id === id)?.name ?? null;
  })();

  // Face stays readable — only where dialogue carries the scene.
  {
    const d = measure((need) => r.dialogue(need));
    if (d.value === null) skip('face', 'Face stays readable', d.needs);
    else if (d.value >= 0.6) {
      if (m.faceCr.value === null) skip('face', 'Face stays readable', m.faceCr.needs);
      else {
        const ok = m.faceCr.value >= 1.5;
        const v = m.faceCr.value.toFixed(1);
        add('face', ok ? 'ok' : 'warn', 'Face stays readable',
          ok ? `Garment-to-skin contrast is ${v}:1, enough to frame the face.`
            : `Garment-to-skin contrast is only ${v}:1 in a dialogue-heavy scene. The neckline can blend into the face.`,
          'face', 'Darken or lighten the collar zone, or add a shadow line at the neck. If the blend is deliberate (exposure, vulnerability) keep it and light the face.');
      }
    }
  }
  // Focal garment separates from the set.
  if (m.crf.value === null) skip('sep', 'Focal garment separates from the set', m.crf.needs);
  else {
    const ok = m.crf.value >= 1.6;
    const v = m.crf.value.toFixed(1);
    add('sep', ok ? 'ok' : 'warn', 'Focal garment separates from the set',
      ok ? `${focalName ?? ''} reads against the location at ${v}:1.`
        : `${focalName ?? ''} reads at only ${v}:1 against the location, so the garment can melt into it.`,
      'visual', 'Shift the garment value away from the set, or ask for a set or lighting change behind the focal character.');
  }
  // Colour count stays low.
  if (m.hues.value === null) skip('hue', 'Colour count stays low', m.hues.needs);
  else {
    const h = m.hues.value;
    const ok = h <= 4;
    add('hue', ok ? 'ok' : 'warn', 'Colour count stays low',
      `${h} distinct hue${h === 1 ? '' : 's'} across the frame${ok ? '.' : '. Past four the audience stops tracking colour as meaning.'}`,
      'hick', 'Neutralise the supporting characters so one or two hues carry the story.');
  }
  // Accent hierarchy.
  if (m.accents.value === null) skip('acc', 'Accent hierarchy is clear', m.accents.needs);
  else {
    const a = m.accents.value;
    if (a >= 3) add('acc', 'warn', 'Too many accents compete', `${a} characters carry an accent colour. They fight for the same focal slot.`, 'hierarchy', 'Keep one accent for the focal character; mute the others to tone-on-tone.');
    else if (a === 0) {
      const p = measure((need) => r.pivot(need));
      if (p.value === null) skip('acc', 'Accent hierarchy is clear', p.needs);
      else if (p.value) add('acc', 'warn', 'No accent at a pivot', 'The hinge or ending has no accent detail for the eye to land on.', 'hierarchy', 'Plant or remove a single accent here so the change is visible.');
      else add('acc', 'ok', 'Accent hierarchy is clear', 'No accents; the scene runs tonal.', 'hierarchy');
    } else add('acc', 'ok', 'Accent hierarchy is clear', `${a} accent${a > 1 ? 's' : ''} in frame.`, 'hierarchy');
  }
  // Stakes are visible in the garment — only in a high-tension scene. His OR, three-valued.
  {
    const t = measure((need) => r.tension(need));
    if (t.value === null) skip('tension', 'Stakes are visible in the garment', t.needs);
    else if (t.value >= 7) {
      const sil = measure((need) => {
        const f = r.focalLook(need);
        if (f === null) return null;
        if (f.look.silhouette === null) { need(`${f.w.name}'s costume silhouette`); return null; }
        return f.look.silhouette;
      });
      const parts: { value: boolean | null; needs: string[] }[] = [
        { value: m.crf.value === null ? null : m.crf.value >= 2.5, needs: m.crf.needs },
        { value: m.sat.value === null ? null : m.sat.value >= 0.2, needs: m.sat.needs },
        { value: sil.value === null ? null : sil.value === 'structured', needs: sil.needs },
      ];
      if (parts.some((p) => p.value === true)) add('tension', 'ok', 'Stakes are visible in the garment', 'High tension is supported by contrast, saturation or a structured silhouette.', 'contrast');
      else if (parts.some((p) => p.value === null)) skip('tension', 'Stakes are visible in the garment', [...new Set(parts.flatMap((p) => p.needs))]);
      else add('tension', 'warn', 'Stakes are visible in the garment', 'Tension is high but the garments are low-contrast, desaturated and soft-edged, so the stakes live only in the acting.', 'contrast', 'Sharpen the silhouette or raise value contrast on the focal character.');
    }
  }
  // Costume signals the turn — at the hinge.
  /* Against the focal character's LAST APPEARANCE before the hinge, not the scene before it. His file compares the
     scene before, where in his sample everyone is in every scene; in a script the focal character is often absent
     from it, and "changes look at the hinge" would then be said of someone in the same costume as last time. A hinge
     with nobody's earlier appearance to compare (the first scene, or their first scene) is not checked, and says so. */
  {
    const hinge = r.is('hinge');
    if (hinge === null) skip('hinge', 'Costume signals the turn', [storyNeed(r.film, 'hinge')]);
    else if (hinge) {
      const same = measure((need) => {
        const f = r.focal(need);
        if (f === null) return null;
        if (f.key === null) { need(`a costume for ${f.name}`); return null; }
        const before = r.film.scenes.slice(0, r.at).reverse().find((s) => s.cast.some((c) => c.id === f.id));
        if (before === undefined) { need(`a scene before the hinge with ${f.name} on screen`); return null; }
        const was = before.looks.get(f.id) ?? null;
        if (was === null) { need(`a costume for ${f.name} in their last scene before the hinge`); return null; }
        return was === f.key;
      });
      if (same.value === null) skip('hinge', 'Costume signals the turn', same.needs);
      else {
        const f = r.worn.find((w) => w.id === r.input.focalCharacterId);
        const name = f?.key === null || f === undefined ? '' : r.film.looks.get(f.key)?.name ?? '';
        add('hinge', same.value ? 'warn' : 'ok', 'Costume signals the turn',
          same.value ? `${focalName ?? ''} wears the same look as in their last scene before the hinge, so the hinge has no costume signal.`
            : `${focalName ?? ''} changes look at the hinge (${name}).`,
          'payoff', 'Remove, add or alter one planted detail on the focal character here.');
      }
    }
  }
  // Ending echoes the opening — at the ending.
  {
    const end = r.is('ending');
    if (end === null) skip('echo', 'Ending echoes the opening', [storyNeed(r.film, 'ending')]);
    /* An ending AT the opening would compare the first scene with itself and always find its own motif: a pass that
       measured nothing. */
    else if (end && r.at === 0) skip('echo', 'Ending echoes the opening', ['an ending after the opening scene']);
    else if (end) {
      const first = r.film.scenes[0];
      const echo = measure((need) => {
        if (first === undefined) throw new Error('impossible: a film with an ending has no first scene');
        const opening = new SceneReader(r.film, first, 0).described(need);
        const here = r.described(need);
        if (opening === null || here === null) return null;
        const motifs = opening.flatMap((x) => (x.look.motif === null ? [] : [x.look.motif]));
        return here.some((x) => x.look.motif !== null && motifs.includes(x.look.motif));
      });
      if (echo.value === null) skip('echo', 'Ending echoes the opening', echo.needs);
      else add('echo', echo.value ? 'ok' : 'warn', 'Ending echoes the opening',
        echo.value ? 'A motif from the first scene returns here, changed or intact.' : 'No motif from the first scene returns, so the arc may not feel closed.',
        'rhythm', 'Bring back one opening detail, visibly altered.');
    }
  }
  // Cultural read: white — information only, on his India layer, when it is known to apply.
  if (r.film.story.culture === 'india') {
    const pale = measure((need) => {
      const d = r.described(need);
      return d === null ? null : d.some((x) => { const o = toHsl(x.look.colour ?? ''); return o.l > 0.82 && o.s < 0.15; });
    });
    const charged = r.input.emotion === 'grief' || r.input.emotion === 'betrayal' || (r.input.tension !== null && r.input.tension >= 7);
    if (pale.value === true && charged) {
      add('cult', 'info', 'Cultural read: white', 'Pale or white garments in a grief or tension scene can read as mourning to many Indian audiences. Use it on purpose.', 'color', 'Keep it if intended; otherwise tint it slightly.');
    }
  }
  return { checks, notChecked };
}

/* ── his sceneJobs() — only from what is known ────────────────────────────── */

function jobsOf(r: SceneReader): { title: string; why: string }[] {
  const j: { title: string; why: string }[] = [];
  const level = r.input.dialogue ?? r.scene.dialogueFromScript;
  const t = r.input.tension;
  const a = r.input.action;
  if (level === 'heavy') j.push({ title: 'Let the face carry the scene', why: 'Dialogue-heavy: viewers read faces while listening, so keep the collar quiet.' });
  if (t !== null && t >= 7) j.push({ title: 'Raise the visual stakes', why: 'Tension is 7 or more: sharpen silhouette and contrast.' });
  if (r.is('hinge') === true) j.push({ title: 'Signal the turn', why: 'This is the hinge: change or remove one planted detail.' });
  if (r.is('ending') === true) j.push({ title: 'Close the arc with an echo', why: 'Return a detail from the first scene, visibly altered.' });
  if (a !== null && a >= 6) j.push({ title: 'Read and move in motion', why: 'Action: choose fabric that shows movement and a silhouette that survives blur.' });
  const night = (r.scene.timeOfDay ?? '').toUpperCase() === 'NIGHT';
  if (night || (r.input.light !== null && /low-key|glow|candle/i.test(r.input.light))) {
    j.push({ title: 'Hold value contrast in low light', why: 'Dark set: separate by value, not hue, which disappears in low light.' });
  }
  if (r.input.intent === 'intimacy' || r.input.emotion === 'warmth') j.push({ title: 'Soften and warm', why: 'Intimacy: lower contrast, softer textures, warmer neutrals.' });
  /* His "no special job" is a claim that nothing applies: made only when everything it reads is known. */
  const allKnown = level !== null && t !== null && a !== null && r.input.intent !== null && r.input.emotion !== null
    && r.is('hinge') !== null && r.is('ending') !== null && r.input.light !== null;
  if (j.length === 0 && allKnown) j.push({ title: 'Support the story quietly', why: 'No special job: keep the baseline intact.' });
  return j;
}

/* ── his suggest() ─────────────────────────────────────────────────────────── */

export function suggest(film: EngineFilm, at: number, characterId: string): { suggestions: SrSuggestion[] | null; needs: string[] } {
  const scene = film.scenes[at];
  if (scene === undefined) throw new Error(`impossible: no scene at ${at}`);
  const r = new SceneReader(film, scene, at);
  const m = measure((need) => {
    const w = r.worn.find((x) => x.id === characterId);
    if (w === undefined) { need('a character on screen in this scene'); return null; }
    const emotion = r.input.emotion;
    if (emotion === null) need('the emotion');
    const bgHex = r.setColour(need);
    const skin = r.skinOf(w, need);
    const t = r.tension(need);
    const level = r.dialogueLevel(need);
    if (emotion === null || bgHex === null || skin === null || t === null || level === null) return null;
    const e = EMOTIONS[emotion];
    const bg = toHsl(bgHex);
    const hot = t >= 7;
    let l = e.l;
    const base = (): string => fromHsl(e.h, e.s, l);
    let b = base();
    const target = hot ? 3 : 2;
    for (let i = 0; i < 40 && contrastRatio(b, bgHex) < target; i += 1) {
      l += bg.l > 0.5 ? -0.025 : 0.025;
      l = clamp(l, 0.04, 0.92);
      b = base();
    }
    const sup = fromHsl(e.h + 28, e.s * 0.6, clamp(l + (l > 0.5 ? -0.12 : 0.12), 0.06, 0.9));
    const neu = fromHsl(e.h, 0.06, bg.l > 0.5 ? 0.18 : 0.78);
    const acc = fromHsl((bg.h + 180) % 360, level === 'heavy' ? 0.45 : 0.62, 0.5);
    const out: SrSuggestion[] = [
      { role: 'Base', hex: b, why: `Carries the "${emotion}" mood at ${contrastRatio(b, bgHex).toFixed(1)}:1 against the set.` },
      { role: 'Support', hex: sup, why: 'Analogous hue for lining, layers or a second character; keeps the frame to one colour family.' },
      { role: 'Neutral', hex: neu, why: 'Anchors the look; opposite value to the set so the silhouette reads in grayscale.' },
      { role: 'Accent', hex: acc, why: `Opposite the set's hue, ${level === 'heavy' ? 'kept soft because the scene is dialogue-led' : 'used on under ten per cent of the figure'}.` },
    ];
    const skinOk = contrastRatio(b, skin);
    if (skinOk < 1.5) {
      out.push({ role: 'Collar', hex: fromHsl(e.h, 0.1, toHsl(skin).l > 0.5 ? 0.2 : 0.85),
        why: `Base is close to this skin tone (${skinOk.toFixed(1)}:1); a collar or scarf with tonal contrast frames the face.` });
    }
    return out;
  });
  return { suggestions: m.value, needs: m.needs };
}

/* ── his clues() — read the ending backward ───────────────────────────────── */

export function clues(film: EngineFilm, endKey: string | null): SrClue[] | null {
  const hingeKey = film.story.hingeKey;
  if (hingeKey === null || endKey === null) return null;
  const endAt = film.scenes.findIndex((s) => s.key === endKey);
  const hingeAtRaw = film.scenes.findIndex((s) => s.key === hingeKey);
  if (endAt < 0 || hingeAtRaw < 0) return null;
  const hingeAt = Math.min(hingeAtRaw, endAt);
  const hinge = film.scenes[hingeAt];
  const end = film.scenes[endAt];
  if (hinge === undefined || end === undefined) return null;
  const pre = film.scenes.slice(0, hingeAt);
  const owners = new Map<string, string>();
  for (const look of film.looks.values()) if (look.motif !== null && !owners.has(look.motif)) owners.set(look.motif, look.characterId);
  const has = (s: EngineScene, m: string): boolean => motifsIn(film, s).includes(m);
  const inScene = (s: EngineScene, id: string): boolean => s.cast.some((c) => c.id === id);
  const rank = { clue: 0, setup: 1, noise: 2 } as const;
  return [...owners].map(([m, owner]) => {
    const setups = pre.filter((s) => has(s, m)).length;
    const at = has(hinge, m);
    const atEnd = has(end, m);
    const ownerAtEnd = inScene(end, owner);
    const ownerAtHinge = inScene(hinge, owner);
    const changed = setups >= 2 && ((ownerAtHinge && !at) || (ownerAtEnd && !atEnd) || (ownerAtHinge && at && ownerAtEnd && !atEnd));
    const status: SrClue['status'] = setups >= 2 && changed ? 'clue' : setups >= 2 ? 'setup' : 'noise';
    return { motif: m, ownerId: owner, setups, status };
  }).sort((a, b) => rank[a.status] - rank[b.status] || b.setups - a.setups);
}

/* ── the film: his saturation arcs ────────────────────────────────────────── */

export function analyseFilm(film: EngineFilm): FilmAnalysis {
  const n = film.scenes.length;
  const actual: Record<string, number | null> = {};
  film.scenes.forEach((s, at) => {
    const m = measure((need) => {
      const cols = new SceneReader(film, s, at).colours(need);
      return cols === null ? null : mean(cols.map((c) => toHsl(c).s));
    });
    actual[s.key] = m.value === null ? null : Math.round(m.value * 1000) / 1000;
  });
  const shape = film.story.shape === null ? null : SHAPES.find((s) => s.key === film.story.shape) ?? null;
  const target: Record<string, number> | null = shape === null ? null : Object.fromEntries(film.scenes.map((s, i) => [
    s.key, Math.round((SAT_MIN + (SAT_MAX - SAT_MIN) * shape.f(n <= 1 ? 0 : i / (n - 1))) * 1000) / 1000,
  ]));
  /* Over the scenes whose colours are known; fewer than two cannot be called an arc. */
  let arcMatch: number | null = null;
  if (target !== null) {
    const known = film.scenes.filter((s) => actual[s.key] !== null && actual[s.key] !== undefined);
    if (known.length >= 2) {
      const gap = mean(known.map((s) => Math.abs((target[s.key] ?? 0) - (actual[s.key] ?? 0))));
      arcMatch = Math.round(clamp(100 * (1 - gap / (SAT_MAX - SAT_MIN))));
    }
  }
  return {
    arcMatch,
    actualSaturation: actual,
    targetSaturation: target,
    clues: clues(film, film.story.endingKey),
    cluesAlt: film.story.altEndingKey === null ? null : clues(film, film.story.altEndingKey),
  };
}

/** Every scene's analysis, by key. */
export function analyseAll(film: EngineFilm): { scenes: Record<string, SceneAnalysis>; film: FilmAnalysis } {
  const scenes: Record<string, SceneAnalysis> = {};
  film.scenes.forEach((s, at) => { scenes[s.key] = analyseScene(film, at); });
  return { scenes, film: analyseFilm(film) };
}
