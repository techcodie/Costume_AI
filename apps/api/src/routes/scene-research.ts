/**
 * SCENE RESEARCH — the teacher's "brain of Content Studio" (his "Scene Research · Content Studio", 3 December
 * 2026), on a production's own script. The contract is apps/web/lib/scene-research.ts.
 *
 *   GET  /v1/scene-research?script=<id>                                → SceneResearch
 *   PUT  /v1/scene-research/scenes/:key?script=<id>   Partial<SceneInput>
 *   PUT  /v1/scene-research/story?script=<id>         Partial<SrStory>
 *   PUT  /v1/scene-research/costumes/:id?script=<id>  Partial<attrs>      (:id is the costume's change key)
 *   PUT  /v1/scene-research/characters/:id?script=<id> { skinTone }
 *   GET  /v1/scene-research/suggest?script=<id>&scene=<key>&character=<id>
 *   PUT  /v1/scene-research/design/map?script=<id>    { centre, rays }  his design map: one centre's rays, whole
 *   GET  /v1/scene-research/design/map/image/:sha256  a ray's picture, inline (the production is ?projectId=)
 *
 * `?projectId=` is the production you are in — the web proxy stamps it on every request — and the script is the
 * one named, or the production's newest parsed draft.
 *
 * NOTHING HERE IS RE-DERIVED. The scenes, their keys and their cast are the breakdown's (`loadBreakdown`, the
 * parse with the operation log applied); the line counts are the parser's (`scene_characters.line_count`, plus the
 * lines under a joint cue it split, which it counts to neither name: joint-lines.ts); the
 * costume each character wears in each scene is `deriveCostumes` over the same boundaries the costume flow and
 * the costume plot use (`userBoundaries`); the mood is the model's stored analysis. What is stored here is only
 * what a designer says (0157), and the engine reasons over both (scene-research/engine.ts).
 *
 * On screen means PHYSICALLY PRESENT: a (V.O.) character is heard, not seen, wears nothing in the frame, and is
 * not in a scene's `characters`. Their lines still count toward the scene's dialogue — the audience is listening.
 *
 * Every PUT reads and validates the whole body before anything is written, and answers with the fresh
 * SceneResearch, so the page shows the figures its change produced.
 */
import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { headingLabelOf } from '../breakdown/heading-correction.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import type { HeadingCorrection } from '../breakdown/types.js';
import { deriveCostumes, type Costume } from '../budget/costumes.js';
import { userBoundaries } from '../budget/service.js';
import { UUID, attachImage, unknownFields } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { jointDialogueLines } from '../joint-lines.js';
import { loadBreakdown } from '../scene-dto.js';
import { storageKeyFor, type Storage } from '../storage.js';
import {
  DESIGN_ACTIVITY, DESIGN_GENRES, DESIGN_QUESTIONS, MAP_MARKERS, MAP_MAX_COLOURS, MAP_MAX_IMAGES, MAP_MAX_RAYS, draftAnswers,
  readDesign, type DesignData, type MapCentre,
} from '../scene-research/design.js';
import {
  EMPTY_INPUT, analyseAll, suggest,
  type EngineFilm, type EngineLook, type EngineScene, type FilmAnalysis, type SceneAnalysis, type SceneInput,
} from '../scene-research/engine.js';
import {
  EMOTION_KEYS, INTENT_KEYS, SHAPE_KEYS, SILHOUETTES, dialogueLevelOf, vocab,
  type DialogueLevel, type EmotionKey, type IntentKey, type ShapeKey, type Silhouette,
} from '../scene-research/vocab.js';

const SCENE_KEY = /^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$/;
const CHANGE_KEY = /^c:[^:]+:(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const DIALOGUE: readonly DialogueLevel[] = ['silent', 'light', 'medium', 'heavy'];

/* ── the response (the contract's shapes) ─────────────────────────────────── */

interface SrScene {
  key: string; label: string; slug: string; intExt: string | null; timeOfDay: string | null; eighths: number | null;
  /** `slug`/`intExt`/`timeOfDay` are the script's; a person's correction rides beside them (✎ Edit scene), and the
      time as printed says what a corrected time's mark reports the script said. */
  headingCorrection: HeadingCorrection | null; timeOfDayRaw: string | null; timeOfDayInherited: boolean;
  characters: { id: string; name: string; speaking: boolean; lines: number }[];
  looks: { characterId: string; costumeId: string | null }[];
  dialogueLines: number;
  dialogueFromScript: DialogueLevel | null;
  mood: { label: string | null; declined: boolean } | null;
  input: SceneInput;
}
interface SrCostume { id: string; characterId: string; name: string; attrs: { colour: string | null; accent: string | null; silhouette: Silhouette | null; texture: number | null; motif: string | null; fabric: string | null } }
interface SrStory {
  hingeKey: string | null; endingKey: string | null; altEndingKey: string | null; shape: ShapeKey | null;
  acts: { act2: string | null; act3: string | null };
  hero: { crisis: string | null; quest: string | null; conquest: string | null };
  system: { answers: ('yes' | 'no' | null)[]; notes: (string | null)[] };
  culture: 'global' | 'india';
}
export interface SceneResearch {
  script: { id: string; filename: string } | null;
  archived: boolean;
  vocab: ReturnType<typeof vocab>;
  story: SrStory;
  characters: { id: string; name: string; skinTone: number | null }[];
  costumes: SrCostume[];
  scenes: SrScene[];
  analysis: { scenes: Record<string, SceneAnalysis>; film: FilmAnalysis };
  /** His Design Mapping module (0163): what was written into his framework for this production. */
  design: DesignData;
}

/* ── reading ──────────────────────────────────────────────────────────────── */

export interface Loaded {
  production: { id: string; archived: boolean };
  body: SceneResearch;
  film: EngineFilm;
  /** On-screen character ids per scene key. */
  castOf: Map<string, Set<string>>;
  costumeKeys: Set<string>;
  /**
   * Each change key's SPAN id: the key the looks run stores a look under (costume_looks.costume_key) and the costume
   * page stores and draws a garment under (costume_images.costume_key, POST /v1/scripts/:id/images). Not the change
   * key: a look describes the scenes it was asked about, so it is keyed on the extent (budget/costumes.ts `id`).
   */
  spanOf: Map<string, string>;
  /** The breakdown's own scenes, in its order — for a reader that needs more of a scene than SrScene carries. */
  breakdown: Awaited<ReturnType<typeof loadBreakdown>>['scenes'];
}

const EMPTY_STORY = (): SrStory => ({
  hingeKey: null, endingKey: null, altEndingKey: null, shape: null,
  acts: { act2: null, act3: null }, hero: { crisis: null, quest: null, conquest: null },
  system: { answers: Array.from({ length: 7 }, () => null), notes: Array.from({ length: 7 }, () => null) },
  culture: 'global',
});

export type Failure = { code: 400 | 404; error: string };

/** Also the Look studio's reader (routes/look-studio.ts): its scenes, cast and costumes are these, not a second derivation. */
export async function load(tx: OrgTx, query: unknown): Promise<Loaded | Failure> {
  const q = (query ?? {}) as Record<string, unknown>;
  const projectId = typeof q['projectId'] === 'string' && UUID.test(q['projectId']) ? q['projectId'] : null;
  if (projectId === null) return { code: 400, error: 'projectId query parameter is required and must be a uuid' };
  const [production] = await tx<{ id: string; archived: boolean }[]>`
    select id, archived_at is not null as archived from projects where id = ${projectId}::uuid`;
  if (production === undefined) return { code: 404, error: 'production not found' };

  let script: { id: string; filename: string } | undefined;
  const asked = q['script'];
  if (asked !== undefined && asked !== '') {
    if (typeof asked !== 'string' || !UUID.test(asked)) return { code: 400, error: 'script must be a uuid' };
    [script] = await tx<{ id: string; filename: string }[]>`
      select id, filename from scripts where id = ${asked}::uuid and project_id = ${projectId}::uuid`;
    if (script === undefined) return { code: 404, error: 'script not found' };
  } else {
    [script] = await tx<{ id: string; filename: string }[]>`
      select id, filename from scripts where project_id = ${projectId}::uuid and status = 'ready'
      order by created_at desc, id desc limit 1`;
  }

  const story = await readStory(tx, projectId);
  const skinRows = await tx<{ character_id: string; skin_tone: number | null }[]>`
    select character_id, skin_tone from scene_research_characters where project_id = ${projectId}::uuid`;
  const skin = new Map(skinRows.map((r) => [r.character_id, r.skin_tone]));

  if (script === undefined) {
    const film: EngineFilm = { scenes: [], looks: new Map(), skin, story: { ...story, culture: story.culture } };
    return {
      production, film, castOf: new Map(), costumeKeys: new Set(), spanOf: new Map(), breakdown: [],
      body: { script: null, archived: production.archived, vocab: vocab(), story, characters: [], costumes: [], scenes: [], analysis: analyseAll(film), design: await readDesign(tx, projectId) },
    };
  }

  const { scenes, log } = await loadBreakdown(tx, script.id);
  const boundaries = await userBoundaries(tx, script.id, scenes, log);
  const spans = deriveCostumes(scenes, boundaries);

  /* The parser's own rows: who, by which cue, present or heard, and how many lines — per parsed scene.
     Grouped by fingerprint AND slug occurrence, not fingerprint alone: the fingerprint hashes slug and body, so two
     word-for-word identical scenes share one (scenes_fingerprint_idx is not unique), and grouping on it alone gave
     each twin the lines of both. Identical scenes share a slug, so the occurrence among that slug tells them apart. */
  interface ParsedRow { fingerprint: string; slug_occurrence: number; character_id: string; cue: string; line_count: number }
  const rows = await tx<ParsedRow[]>`
    select s.fingerprint, s.slug_occurrence, sc.character_id, upper(btrim(sc.cue)) as cue, sc.line_count
    from scene_characters sc join scenes s on s.id = sc.scene_id where s.script_id = ${script.id}::uuid`;
  const parsedOf = (fingerprint: string, occurrence: number): string => `${fingerprint}|${occurrence}`;
  const byParsed = new Map<string, ParsedRow[]>();
  const cueToId = new Map<string, string>();
  for (const r of rows) {
    const k = parsedOf(r.fingerprint, r.slug_occurrence);
    byParsed.set(k, [...(byParsed.get(k) ?? []), r]);
    cueToId.set(r.cue, r.character_id);
  }
  const roster = await tx<{ id: string; canonical_name: string; normalized: string }[]>`
    select id, canonical_name, normalized from characters where project_id = ${projectId}::uuid`;
  const nameOf = new Map(roster.map((c) => [c.id, c.canonical_name]));
  const byNormalized = new Map(roster.map((c) => [c.normalized.toUpperCase(), c.id]));
  const idOfCue = (cue: string): string | null => {
    const up = cue.trim().toUpperCase();
    return cueToId.get(up) ?? byNormalized.get(up) ?? byNormalized.get(up.replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim()) ?? null;
  };

  /* Which costume each character wears in each scene: the derivation's own spans, by its change key. */
  const wearing = new Map<string, string>();
  for (const span of spans) for (const sceneId of span.sceneRowIds) wearing.set(`${sceneId}|${span.character}`, span.changeKey);

  const inputs = await readInputs(tx, projectId);
  // Counted on the heading the label SHOWS — a corrected one is a different line from the script's.
  const slugCount = new Map<string, number>();
  for (const s of scenes) slugCount.set(headingLabelOf(s), (slugCount.get(headingLabelOf(s)) ?? 0) + 1);

  const outScenes: SrScene[] = [];
  const engineScenes: EngineScene[] = [];
  const castOf = new Map<string, Set<string>>();
  const appearing: string[] = [];
  for (const s of scenes) {
    const key = breakdownKeyOf(s);
    /* A breakdown key outside the vocabulary is a broken invariant, not a scene to leave out: leaving it out
       would analyse a film with a scene missing and say nothing (CLAUDE.md, throw on a confident falsehood). */
    if (!SCENE_KEY.test(key)) throw new Error(`impossible: scene key ${key} is outside the p:/m:/a: vocabulary`);
    const parts = s.origin === 'merged' ? (s.mergedFrom ?? []).map((c) => parsedOf(c.fingerprint, c.slugOccurrence))
      : s.origin === 'parsed' ? [parsedOf(s.fingerprint, s.slugOccurrence)] : [];
    const parsedRows = parts.flatMap((k) => byParsed.get(k) ?? []);
    const linesOf = new Map<string, number>();
    for (const r of parsedRows) linesOf.set(r.character_id, (linesOf.get(r.character_id) ?? 0) + r.line_count);
    // The parser's counts, plus the lines spoken together under a joint cue it split, which those counts give to
    // neither name: without them a scene whose only speech is a joint cue reads as silent (joint-lines.ts, 0238).
    const dialogueLines = parsedRows.reduce((n, r) => n + r.line_count, 0) + jointDialogueLines(s);

    const chars: SrScene['characters'] = [];
    const looks: SrScene['looks'] = [];
    const engineLooks = new Map<string, string | null>();
    for (const c of s.characters) {
      if (!c.physicallyPresent) continue;
      const id = idOfCue(c.cue);
      if (id === null || chars.some((x) => x.id === id)) continue;
      chars.push({ id, name: nameOf.get(id) ?? c.cue, speaking: c.speaking, lines: linesOf.get(id) ?? 0 });
      const change = wearing.get(`${s.id}|${c.cue.trim().toUpperCase()}`) ?? null;
      looks.push({ characterId: id, costumeId: change });
      engineLooks.set(id, change);
      if (!appearing.includes(id)) appearing.push(id);
    }
    castOf.set(key, new Set(chars.map((c) => c.id)));
    const meta = s.metadata as { moodLabel?: unknown; moodTag?: unknown; moodDeclined?: unknown } | null;
    const label = typeof meta?.moodLabel === 'string' ? meta.moodLabel : typeof meta?.moodTag === 'string' ? meta.moodTag : null;
    const numbered = s.displayNumber !== null && s.displayNumber !== '' ? `Sc ${s.displayNumber} · ` : '';
    const page = numbered === '' && (slugCount.get(headingLabelOf(s)) ?? 0) > 1 && s.pageStart !== null ? ` · page ${s.pageStart}` : '';
    const input = inputs.get(key) ?? EMPTY_INPUT;
    const fromScript = s.origin === 'added' ? null : dialogueLevelOf(dialogueLines);
    outScenes.push({
      // A corrected heading names the scene as corrected (`headingLabelOf`): the label is read where no mark is drawn.
      key, label: `${numbered}${headingLabelOf(s)}${page}`, slug: s.slug, intExt: s.intExt, timeOfDay: s.timeOfDay,
      headingCorrection: s.headingCorrection, timeOfDayRaw: s.timeOfDayRaw, timeOfDayInherited: s.timeOfDayInherited,
      eighths: s.eighths ?? null, characters: chars, looks, dialogueLines, dialogueFromScript: fromScript,
      mood: meta === null ? null : { label, declined: meta.moodDeclined === true },
      input,
    });
    engineScenes.push({ key, timeOfDay: s.timeOfDay, cast: chars.map((c) => ({ id: c.id, name: c.name })), looks: engineLooks, dialogueFromScript: fromScript, input });
  }

  /* The costumes worn ON SCREEN somewhere in the draft, numbered within their character in document order (the
     derivation's own numbering, so "costume 2 of 3" agrees with the costume plot), with what the designer said. A
     span the derivation keeps for a voice-only speaker is worn in no frame, so it is not one of the tool's costumes. */
  const wornOnScreen = new Set(outScenes.flatMap((s) => s.looks.flatMap((l) => (l.costumeId === null ? [] : [l.costumeId]))));
  const stored = await tx<{ change_key: string; colour: string | null; accent: string | null; silhouette: Silhouette | null; texture: number | null; motif: string | null; fabric: string | null }[]>`
    select change_key, colour, accent, silhouette, texture, motif, fabric from scene_research_looks where project_id = ${projectId}::uuid`;
  const attrsOf = new Map(stored.map((r) => [r.change_key, r]));
  const totals = new Map<string, number>();
  for (const sp of spans) totals.set(sp.character, (totals.get(sp.character) ?? 0) + 1);
  const seen = new Map<string, number>();
  const costumes: SrCostume[] = [];
  const engineCostumes = new Map<string, EngineLook>();
  for (const sp of spans as readonly Costume[]) {
    const characterId = idOfCue(sp.character);
    if (characterId === null) continue;
    const ordinal = (seen.get(sp.character) ?? 0) + 1;
    seen.set(sp.character, ordinal);
    if (!wornOnScreen.has(sp.changeKey)) continue;
    const a = attrsOf.get(sp.changeKey);
    const attrs = {
      colour: a?.colour ?? null, accent: a?.accent ?? null, silhouette: a?.silhouette ?? null,
      texture: a?.texture ?? null, motif: a?.motif ?? null, fabric: a?.fabric ?? null,
    };
    const name = `${nameOf.get(characterId) ?? sp.character} · costume ${ordinal} of ${totals.get(sp.character) ?? ordinal}`;
    costumes.push({ id: sp.changeKey, characterId, name, attrs });
    engineCostumes.set(sp.changeKey, { characterId, name, ...attrs });
  }

  const film: EngineFilm = { scenes: engineScenes, looks: engineCostumes, skin, story: { ...story } };
  return {
    production, film, castOf, costumeKeys: new Set(costumes.map((c) => c.id)),
    spanOf: new Map(spans.map((sp) => [sp.changeKey, sp.id])), breakdown: scenes,
    body: {
      script, archived: production.archived, vocab: vocab(), story,
      characters: appearing.map((id) => ({ id, name: nameOf.get(id) ?? '', skinTone: skin.get(id) ?? null })),
      costumes, scenes: outScenes, analysis: analyseAll(film), design: await readDesign(tx, projectId),
    },
  };
}

async function readInputs(tx: OrgTx, projectId: string): Promise<Map<string, SceneInput>> {
  const rows = await tx<{
    scene_key: string; light: string | null; set_colour: string | null; tension: number | null; action: number | null;
    dialogue: DialogueLevel | null; emotion: EmotionKey | null; intent: IntentKey | null; focal_character_id: string | null;
    drama: string | null; takeaway: string | null; pixar_stage: number | null;
    statement_who: string | null; statement_what: string | null; statement_why: string | null;
  }[]>`select scene_key, light, set_colour, tension, action, dialogue, emotion, intent, focal_character_id, drama, takeaway,
         pixar_stage, statement_who, statement_what, statement_why
       from scene_research_scenes where project_id = ${projectId}::uuid`;
  return new Map(rows.map((r) => [r.scene_key, {
    light: r.light, setColour: r.set_colour, tension: r.tension, action: r.action, dialogue: r.dialogue, emotion: r.emotion,
    intent: r.intent, focalCharacterId: r.focal_character_id, drama: r.drama, takeaway: r.takeaway, pixarStage: r.pixar_stage,
    statement: { who: r.statement_who, what: r.statement_what, why: r.statement_why },
  }]));
}

async function readStory(tx: OrgTx, projectId: string): Promise<SrStory> {
  const story = EMPTY_STORY();
  const [s] = await tx<{
    hinge_key: string | null; ending_key: string | null; alt_ending_key: string | null; shape: ShapeKey | null;
    act2_key: string | null; act3_key: string | null; crisis_key: string | null; quest_key: string | null; conquest_key: string | null;
    culture: 'global' | 'india';
  }[]>`select hinge_key, ending_key, alt_ending_key, shape, act2_key, act3_key, crisis_key, quest_key, conquest_key, culture
       from scene_research_story where project_id = ${projectId}::uuid`;
  if (s !== undefined) {
    story.hingeKey = s.hinge_key; story.endingKey = s.ending_key; story.altEndingKey = s.alt_ending_key; story.shape = s.shape;
    story.acts = { act2: s.act2_key, act3: s.act3_key };
    story.hero = { crisis: s.crisis_key, quest: s.quest_key, conquest: s.conquest_key };
    story.culture = s.culture;
  }
  const system = await tx<{ step: number; answer: 'yes' | 'no' | null; note: string | null }[]>`
    select step, answer, note from scene_research_system where project_id = ${projectId}::uuid`;
  for (const r of system) {
    story.system.answers[r.step - 1] = r.answer;
    story.system.notes[r.step - 1] = r.note;
  }
  return story;
}

/* ── validating a body, whole, before anything is written ─────────────────── */

class Refused extends Error {}
const refuse = (message: string): never => { throw new Refused(message); };

/* Postgres text cannot hold NUL (it fails with 22021, a 500), and the other control characters are never a
   designer's words; tab and line breaks are. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function textOrNull(v: unknown, field: string, max: number): string | null {
  if (v === null) return null;
  if (typeof v !== 'string') return refuse(`${field} must be text or null`);
  if (CONTROL.test(v)) return refuse(`${field} contains a control character`);
  const t = v.trim();
  if (t === '') return null;
  if (t.length > max) return refuse(`${field} is longer than ${max} characters`);
  return t;
}
function intOrNull(v: unknown, field: string, lo: number, hi: number): number | null {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) return refuse(`${field} must be a whole number from ${lo} to ${hi}, or null`);
  return v;
}
function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) return refuse(`${field} must be one of ${allowed.join(', ')}, or null`);
  return v as T;
}
function hexOrNull(v: unknown, field: string): string | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !HEX.test(v)) return refuse(`${field} must be a colour like #1a2b3c, or null`);
  return v.toLowerCase();
}
function sceneKeyOrNull(v: unknown, field: string, keys: ReadonlySet<string>): string | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !SCENE_KEY.test(v)) return refuse(`${field} must be a scene key (p:, m: or a:), or null`);
  if (!keys.has(v)) return refuse(`${field} is not a scene of this draft`);
  return v;
}
function objectBody(body: unknown): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return refuse('send an object');
  return body as Record<string, unknown>;
}
const has = (b: Record<string, unknown>, k: string): boolean => Object.prototype.hasOwnProperty.call(b, k);

/* ── routes ───────────────────────────────────────────────────────────────── */

export function registerSceneResearch(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /** Load, refuse an archived production, validate the body against what was loaded, then write. */
  const write = (run: (tx: OrgTx, l: Loaded, body: Record<string, unknown>, userId: string, params: Record<string, string>) => Promise<void>) =>
    orgRoute(async ({ tx, membership, request, reply }) => {
      const l = await load(tx, request.query);
      if ('error' in l) return reply.code(l.code).send({ error: l.error });
      if (l.production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
      try {
        await run(tx, l, objectBody(request.body), membership.userId, request.params as Record<string, string>);
      } catch (e) {
        if (e instanceof Refused) return reply.code(400).send({ error: e.message });
        if (e instanceof NotFound) return reply.code(404).send({ error: e.message });
        throw e;
      }
      const fresh = await load(tx, request.query);
      if ('error' in fresh) return reply.code(fresh.code).send({ error: fresh.error });
      return fresh.body;
    });

  app.get('/v1/scene-research', orgRoute(async ({ tx, request, reply }) => {
    const l = await load(tx, request.query);
    if ('error' in l) return reply.code(l.code).send({ error: l.error });
    return l.body;
  }));

  app.put('/v1/scene-research/scenes/:key', write(async (tx, l, b, userId, params) => {
    const key = params['key'] ?? '';
    if (!SCENE_KEY.test(key)) refuse('the scene must be named by its key (p:, m: or a:)');
    const cast = l.castOf.get(key);
    if (cast === undefined) throw new NotFound('That scene is not in this draft.');
    const bad = unknownFields(b, ['light', 'setColour', 'tension', 'action', 'dialogue', 'emotion', 'intent', 'focalCharacterId', 'drama', 'takeaway', 'pixarStage', 'statement']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const set: Record<string, string | number | null> = {};
    if (has(b, 'light')) set['light'] = textOrNull(b['light'], 'light', 120);
    if (has(b, 'setColour')) set['set_colour'] = hexOrNull(b['setColour'], 'setColour');
    if (has(b, 'tension')) set['tension'] = intOrNull(b['tension'], 'tension', 0, 10);
    if (has(b, 'action')) set['action'] = intOrNull(b['action'], 'action', 0, 10);
    if (has(b, 'dialogue')) set['dialogue'] = oneOf(b['dialogue'], 'dialogue', DIALOGUE);
    if (has(b, 'emotion')) set['emotion'] = oneOf(b['emotion'], 'emotion', EMOTION_KEYS);
    if (has(b, 'intent')) set['intent'] = oneOf(b['intent'], 'intent', INTENT_KEYS);
    if (has(b, 'focalCharacterId')) {
      const v = b['focalCharacterId'];
      if (v !== null && (typeof v !== 'string' || !UUID.test(v))) refuse('focalCharacterId must be a character id, or null');
      if (typeof v === 'string' && !cast.has(v)) refuse('the focal character must be someone on screen in this scene');
      set['focal_character_id'] = v as string | null;
    }
    if (has(b, 'drama')) set['drama'] = textOrNull(b['drama'], 'drama', 1000);
    if (has(b, 'takeaway')) set['takeaway'] = textOrNull(b['takeaway'], 'takeaway', 1000);
    if (has(b, 'pixarStage')) set['pixar_stage'] = intOrNull(b['pixarStage'], 'pixarStage', 1, 6);
    if (has(b, 'statement')) {
      const st = objectBody(b['statement']);
      const extra = unknownFields(st, ['who', 'what', 'why']);
      if (extra.length > 0) refuse(`unknown field(s) in statement: ${extra.join(', ')}`);
      if (has(st, 'who')) set['statement_who'] = textOrNull(st['who'], 'statement.who', 300);
      if (has(st, 'what')) set['statement_what'] = textOrNull(st['what'], 'statement.what', 300);
      if (has(st, 'why')) set['statement_why'] = textOrNull(st['why'], 'statement.why', 300);
    }
    if (Object.keys(set).length === 0) refuse('nothing to change');
    const row = { org_id: await orgOf(tx, l.production.id), project_id: l.production.id, scene_key: key, ...set, updated_by: userId };
    await tx`insert into scene_research_scenes ${tx(row)}
      on conflict (project_id, scene_key) do update set ${tx({ ...set, updated_by: userId })}, updated_at = now()`;
  }));

  app.put('/v1/scene-research/story', write(async (tx, l, b, userId) => {
    const bad = unknownFields(b, ['hingeKey', 'endingKey', 'altEndingKey', 'shape', 'acts', 'hero', 'system', 'culture']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const keys = new Set(l.castOf.keys());
    const set: Record<string, string | null> = {};
    if (has(b, 'hingeKey')) set['hinge_key'] = sceneKeyOrNull(b['hingeKey'], 'hingeKey', keys);
    if (has(b, 'endingKey')) set['ending_key'] = sceneKeyOrNull(b['endingKey'], 'endingKey', keys);
    if (has(b, 'altEndingKey')) set['alt_ending_key'] = sceneKeyOrNull(b['altEndingKey'], 'altEndingKey', keys);
    if (has(b, 'shape')) set['shape'] = oneOf(b['shape'], 'shape', SHAPE_KEYS);
    if (has(b, 'acts')) {
      const a = objectBody(b['acts']);
      const extra = unknownFields(a, ['act2', 'act3']);
      if (extra.length > 0) refuse(`unknown field(s) in acts: ${extra.join(', ')}`);
      if (has(a, 'act2')) set['act2_key'] = sceneKeyOrNull(a['act2'], 'acts.act2', keys);
      if (has(a, 'act3')) set['act3_key'] = sceneKeyOrNull(a['act3'], 'acts.act3', keys);
    }
    if (has(b, 'hero')) {
      const h = objectBody(b['hero']);
      const extra = unknownFields(h, ['crisis', 'quest', 'conquest']);
      if (extra.length > 0) refuse(`unknown field(s) in hero: ${extra.join(', ')}`);
      if (has(h, 'crisis')) set['crisis_key'] = sceneKeyOrNull(h['crisis'], 'hero.crisis', keys);
      if (has(h, 'quest')) set['quest_key'] = sceneKeyOrNull(h['quest'], 'hero.quest', keys);
      if (has(h, 'conquest')) set['conquest_key'] = sceneKeyOrNull(h['conquest'], 'hero.conquest', keys);
    }
    /* Act III cannot begin at or before Act II. Judged on what the row WILL hold — this body over the stored one —
       so sending only act3 is checked against the act2 already kept. A kept key this draft no longer has is not
       compared: its place is unknown. */
    {
      const order = new Map(l.film.scenes.map((s, i) => [s.key, i]));
      const act2 = has(set, 'act2_key') ? set['act2_key'] ?? null : l.body.story.acts.act2;
      const act3 = has(set, 'act3_key') ? set['act3_key'] ?? null : l.body.story.acts.act3;
      const a2 = act2 === null ? undefined : order.get(act2);
      const a3 = act3 === null ? undefined : order.get(act3);
      if (a2 !== undefined && a3 !== undefined && a3 <= a2) refuse('Act III must begin after Act II');
    }
    if (has(b, 'culture')) {
      const c = b['culture'];
      if (c !== 'global' && c !== 'india') refuse('culture must be global or india');
      set['culture'] = c as string;
    }
    let answers: ('yes' | 'no' | null)[] | null = null;
    let notes: (string | null)[] | null = null;
    if (has(b, 'system')) {
      const s = objectBody(b['system']);
      const extra = unknownFields(s, ['answers', 'notes']);
      if (extra.length > 0) refuse(`unknown field(s) in system: ${extra.join(', ')}`);
      if (has(s, 'answers')) {
        const v = s['answers'];
        if (!Array.isArray(v) || v.length !== 7) refuse('system.answers must list all seven steps');
        answers = (v as unknown[]).map((x, i) => oneOf(x, `system.answers[${i}]`, ['yes', 'no'] as const));
      }
      if (has(s, 'notes')) {
        const v = s['notes'];
        if (!Array.isArray(v) || v.length !== 7) refuse('system.notes must list all seven steps');
        notes = (v as unknown[]).map((x, i) => textOrNull(x, `system.notes[${i}]`, 2000));
      }
    }
    if (Object.keys(set).length === 0 && answers === null && notes === null) refuse('nothing to change');
    const org = await orgOf(tx, l.production.id);
    if (Object.keys(set).length > 0) {
      await tx`insert into scene_research_story ${tx({ project_id: l.production.id, org_id: org, ...set, updated_by: userId })}
        on conflict (project_id) do update set ${tx({ ...set, updated_by: userId })}, updated_at = now()`;
    }
    for (let i = 0; i < 7; i += 1) {
      const step: Record<string, string | null> = {};
      if (answers !== null) step['answer'] = answers[i] ?? null;
      if (notes !== null) step['note'] = notes[i] ?? null;
      if (Object.keys(step).length === 0) continue;
      await tx`insert into scene_research_system ${tx({ project_id: l.production.id, org_id: org, step: i + 1, ...step })}
        on conflict (project_id, step) do update set ${tx(step)}, updated_at = now()`;
    }
  }));

  app.put('/v1/scene-research/costumes/:id', write(async (tx, l, b, userId, params) => {
    const key = params['id'] ?? '';
    if (!CHANGE_KEY.test(key)) refuse('the costume must be named by its change key');
    if (!l.costumeKeys.has(key)) throw new NotFound('That costume is not in this draft.');
    const bad = unknownFields(b, ['colour', 'accent', 'silhouette', 'texture', 'motif', 'fabric']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const set: Record<string, string | number | null> = {};
    if (has(b, 'colour')) set['colour'] = hexOrNull(b['colour'], 'colour');
    if (has(b, 'accent')) set['accent'] = hexOrNull(b['accent'], 'accent');
    if (has(b, 'silhouette')) set['silhouette'] = oneOf(b['silhouette'], 'silhouette', SILHOUETTES);
    if (has(b, 'texture')) set['texture'] = intOrNull(b['texture'], 'texture', 0, 10);
    if (has(b, 'motif')) set['motif'] = textOrNull(b['motif'], 'motif', 120);
    if (has(b, 'fabric')) set['fabric'] = textOrNull(b['fabric'], 'fabric', 120);
    if (Object.keys(set).length === 0) refuse('nothing to change');
    const org = await orgOf(tx, l.production.id);
    await tx`insert into scene_research_looks ${tx({ org_id: org, project_id: l.production.id, change_key: key, ...set, updated_by: userId })}
      on conflict (project_id, change_key) do update set ${tx({ ...set, updated_by: userId })}, updated_at = now()`;
  }));

  app.put('/v1/scene-research/characters/:id', write(async (tx, l, b, _userId, params) => {
    const id = params['id'] ?? '';
    if (!UUID.test(id)) refuse('the character must be named by its id');
    if (!l.body.characters.some((c) => c.id === id)) throw new NotFound('That character is not in this draft.');
    const bad = unknownFields(b, ['skinTone']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    if (!has(b, 'skinTone')) refuse('nothing to change');
    const tone = intOrNull(b['skinTone'], 'skinTone', 1, 6);
    const org = await orgOf(tx, l.production.id);
    await tx`insert into scene_research_characters ${tx({ character_id: id, org_id: org, project_id: l.production.id, skin_tone: tone })}
      on conflict (character_id) do update set skin_tone = ${tone}, updated_at = now()`;
  }));

  /* ── his Design Mapping (0163) ── */

  /** One of his seven questions for one scene: text saves it, null or blank clears it. */
  app.put('/v1/scene-research/design/answers/:key', write(async (tx, l, b, userId, params) => {
    const key = params['key'] ?? '';
    if (!SCENE_KEY.test(key)) refuse('the scene must be named by its key (p:, m: or a:)');
    if (!l.castOf.has(key)) throw new NotFound('That scene is not in this draft.');
    const bad = unknownFields(b, ['question', 'answer']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const question = oneOf(b['question'], 'question', DESIGN_QUESTIONS) ?? refuse(`question must be one of ${DESIGN_QUESTIONS.join(', ')}`);
    const answer = textOrNull(b['answer'], 'answer', 2000);
    if (answer === null) {
      await tx`delete from design_answers where project_id = ${l.production.id}::uuid and scene_key = ${key} and question = ${question}`;
      return;
    }
    const row = { org_id: await orgOf(tx, l.production.id), project_id: l.production.id, scene_key: key, question, answer, updated_by: userId };
    await tx`insert into design_answers ${tx(row)}
      on conflict (project_id, scene_key, question) do update set answer = excluded.answer, updated_by = excluded.updated_by, updated_at = now()`;
  }));

  /** His "Draft empty answers from the scene": only the empty ones, only from what is set (scene-research/design.ts). */
  app.post('/v1/scene-research/design/answers/:key/draft', write(async (tx, l, _b, userId, params) => {
    const key = params['key'] ?? '';
    if (!SCENE_KEY.test(key)) refuse('the scene must be named by its key (p:, m: or a:)');
    const scene = l.body.scenes.find((s) => s.key === key);
    if (scene === undefined) throw new NotFound('That scene is not in this draft.');
    const names = new Map(l.body.characters.map((c) => [c.id, c.name]));
    const drafted = draftAnswers(scene, {
      emotion: (k) => l.body.vocab.emotions.find((e) => e.key === k)?.label,
      intent: (k) => l.body.vocab.intents.find((x) => x.key === k)?.label,
      character: (id) => names.get(id),
    });
    const have = l.body.design.answers[key] ?? {};
    const org = await orgOf(tx, l.production.id);
    for (const [question, answer] of Object.entries(drafted)) {
      if (have[question as keyof typeof have] !== undefined || answer === undefined) continue;
      await tx`insert into design_answers ${tx({ org_id: org, project_id: l.production.id, scene_key: key, question, answer, updated_by: userId })}
        on conflict (project_id, scene_key, question) do nothing`;
    }
  }));

  /**
   * HIS DESIGN MAP: one centre's rays, written whole — the list is the order around the centre, so a ray added,
   * moved, edited or deleted is one save of the centre's list. A ray's id is minted by the page when the idea is
   * added and kept from then on, so the ray is the same ray however its words change. Pictures are uploaded
   * first (lib/upload.ts) and named here by their sha256; each must be readable in the production's storage.
   */
  app.put('/v1/scene-research/design/map', write(async (tx, l, b, userId) => {
    const bad = unknownFields(b, ['centre', 'rays']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const c = objectBody(b['centre']);
    let centre: MapCentre;
    if (c['kind'] === 'character') {
      const id = c['id'];
      if (typeof id !== 'string' || !UUID.test(id)) return refuse('a character centre is named by the character\'s id');
      if (!l.body.characters.some((x) => x.id === id)) throw new NotFound('That character is not in this draft.');
      centre = { kind: 'character', id };
    } else if (c['kind'] === 'scene') {
      const key = c['key'];
      if (typeof key !== 'string' || !SCENE_KEY.test(key)) return refuse('a scene centre is named by its key (p:, m: or a:)');
      if (!l.castOf.has(key)) throw new NotFound('That scene is not in this draft.');
      centre = { kind: 'scene', key };
    } else {
      return refuse('centre.kind must be character or scene');
    }
    const extra = unknownFields(c, centre.kind === 'character' ? ['kind', 'id'] : ['kind', 'key']);
    if (extra.length > 0) refuse(`unknown field(s) in centre: ${extra.join(', ')}`);
    const list = b['rays'];
    if (!Array.isArray(list)) return refuse('rays must be a list');
    if (list.length > MAP_MAX_RAYS) refuse(`a map has at most ${MAP_MAX_RAYS} rays`);
    const org = await orgOf(tx, l.production.id);
    const seen = new Set<string>();
    const rows: Record<string, unknown>[] = [];
    for (const [i, raw] of list.entries()) {
      const r = objectBody(raw);
      const at = `ray ${i + 1}`;
      const unknownRay = unknownFields(r, ['id', 'idea', 'colour', 'marker', 'length', 'palette', 'images', 'note']);
      if (unknownRay.length > 0) refuse(`unknown field(s) in ${at}: ${unknownRay.join(', ')}`);
      const id = r['id'];
      if (typeof id !== 'string' || !UUID.test(id)) return refuse(`${at} needs its id`);
      if (seen.has(id.toLowerCase())) refuse(`${at} repeats the id of another ray`);
      seen.add(id.toLowerCase());
      const idea = textOrNull(r['idea'], `${at}'s idea`, 60);
      if (idea === null) return refuse(`${at} needs an idea`);
      const colour = hexOrNull(r['colour'], `${at}'s colour`);
      if (colour === null) return refuse(`${at} needs a colour`);
      const marker = oneOf(r['marker'], `${at}'s marker`, MAP_MARKERS);
      if (marker === null) return refuse(`${at} needs a marker`);
      const length = intOrNull(r['length'], `${at}'s length`, 1, 4);
      if (length === null) return refuse(`${at} needs a length`);
      const paletteRaw = r['palette'] ?? [];
      if (!Array.isArray(paletteRaw) || paletteRaw.length > MAP_MAX_COLOURS) return refuse(`${at}'s colours are a list of at most ${MAP_MAX_COLOURS}`);
      const palette = paletteRaw.map((h, j) => {
        const v = hexOrNull(h, `${at}'s colour ${j + 1}`);
        return v === null ? refuse(`${at}'s colour ${j + 1} is empty`) : v;
      });
      const imagesRaw = r['images'] ?? [];
      if (!Array.isArray(imagesRaw) || imagesRaw.length > MAP_MAX_IMAGES) return refuse(`${at}'s pictures are a list of at most ${MAP_MAX_IMAGES}`);
      const images: { sha256: string; mediaType: string }[] = [];
      for (const im of imagesRaw) {
        const o = objectBody(im);
        const extraIm = unknownFields(o, ['sha256', 'mediaType']);
        if (extraIm.length > 0) refuse(`unknown field(s) in a picture of ${at}: ${extraIm.join(', ')}`);
        const got = await attachImage(tx, storage, org, l.production.id, o);
        if ('error' in got) return refuse(`${at}: ${got.error}`);
        images.push({ sha256: got.image.sha256, mediaType: got.image.mediaType });
      }
      const note = r['note'] === undefined ? '' : textOrNull(r['note'], `${at}'s note`, 2000) ?? '';
      rows.push({
        id: id.toLowerCase(), org_id: org, project_id: l.production.id, centre_kind: centre.kind,
        character_id: centre.kind === 'character' ? centre.id : null, scene_key: centre.kind === 'scene' ? centre.key : null,
        position: i, idea, colour, marker, length, palette, images: tx.json(images), note, updated_by: userId,
      });
    }
    // One production's map saves one at a time: the page sends a centre's whole list on every change, and two saves
    // in flight together would both delete the old rows and then both insert the same ids.
    await tx`select pg_advisory_xact_lock(hashtextextended(${`design_map:${l.production.id}`}, 0))`;
    // An id already used by a ray around ANOTHER centre is a different ray: refused, never moved.
    if (seen.size > 0) {
      // The id is the table's primary key, so any production's ray counts; NULL comparisons go FALSE inside AND.
      const taken = centre.kind === 'character'
        ? await tx<{ id: string }[]>`select id from design_map_rays where id in ${tx([...seen])}
            and not (project_id = ${l.production.id}::uuid and centre_kind = 'character' and character_id = ${centre.id}::uuid)`
        : await tx<{ id: string }[]>`select id from design_map_rays where id in ${tx([...seen])}
            and not (project_id = ${l.production.id}::uuid and centre_kind = 'scene' and scene_key = ${centre.key})`;
      if (taken.length > 0) refuse('a ray of this list belongs to another centre of the map');
    }
    if (centre.kind === 'character') {
      await tx`delete from design_map_rays where project_id = ${l.production.id}::uuid and centre_kind = 'character' and character_id = ${centre.id}::uuid`;
    } else {
      await tx`delete from design_map_rays where project_id = ${l.production.id}::uuid and centre_kind = 'scene' and scene_key = ${centre.key}`;
    }
    for (const row of rows) await tx`insert into design_map_rays ${tx(row)}`;
  }));

  /** A ray's picture, inline: only one a ray of this production names, with the type it was kept as. */
  app.get('/v1/scene-research/design/map/image/:sha', orgRoute(async ({ tx, membership, request, reply }) => {
    const sha = ((request.params as { sha?: string }).sha ?? '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha)) return reply.code(400).send({ error: 'name the picture by its sha256' });
    const q = (request.query ?? {}) as Record<string, unknown>;
    const projectId = typeof q['projectId'] === 'string' && UUID.test(q['projectId']) ? q['projectId'] : null;
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const [hit] = await tx<{ media_type: string }[]>`
      select e.v ->> 'mediaType' as media_type
      from design_map_rays r, jsonb_array_elements(r.images) as e(v)
      where r.project_id = ${projectId}::uuid and e.v ->> 'sha256' = ${sha}
      limit 1`;
    if (hit === undefined) return reply.code(404).send({ error: 'no ray of this production shows that picture' });
    const bytes = await storage.get(storageKeyFor(membership.orgId, projectId, sha));
    reply.header('content-type', hit.media_type);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    reply.header('cache-control', 'private, max-age=31536000, immutable');
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /** One of his design-thinking activities, done or not. */
  app.put('/v1/scene-research/design/process', write(async (tx, l, b, userId) => {
    const bad = unknownFields(b, ['activity', 'done']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const activity = b['activity'];
    if (typeof activity !== 'string' || !DESIGN_ACTIVITY.test(activity)) refuse('activity must be one of his, like emp0 or tes3');
    if (typeof b['done'] !== 'boolean') refuse('done must be true or false');
    if (b['done'] === true) {
      await tx`insert into design_process ${tx({ org_id: await orgOf(tx, l.production.id), project_id: l.production.id, activity: activity as string, done_by: userId })}
        on conflict (project_id, activity) do nothing`;
    } else {
      await tx`delete from design_process where project_id = ${l.production.id}::uuid and activity = ${activity as string}`;
    }
  }));

  /** A genre segment's name or costume note, as this production rewrites it; null goes back to his. */
  app.put('/v1/scene-research/design/anatomy', write(async (tx, l, b, userId) => {
    const bad = unknownFields(b, ['genre', 'segment', 'name', 'note', 'weight', 'colour']);
    if (bad.length > 0) refuse(`unknown field(s): ${bad.join(', ')}`);
    const genre = b['genre'];
    if (typeof genre !== 'string' || DESIGN_GENRES[genre] === undefined) refuse(`genre must be one of ${Object.keys(DESIGN_GENRES).join(', ')}`);
    const count = DESIGN_GENRES[genre as string] ?? 0;
    const segment = intOrNull(b['segment'], 'segment', 0, count - 1) ?? refuse(`segment must be a whole number from 0 to ${count - 1}`);
    // Only the fields sent are written: a name and a note saved at once from two places both stay.
    const sent: { name?: string | null; note?: string | null; weight?: number | null; colour?: string | null } = {};
    if (has(b, 'name')) sent.name = textOrNull(b['name'], 'name', 80);
    if (has(b, 'note')) sent.note = textOrNull(b['note'], 'note', 1000);
    if (has(b, 'weight')) sent.weight = intOrNull(b['weight'], 'weight', 2, 41);
    if (has(b, 'colour')) sent.colour = hexOrNull(b['colour'], 'colour');
    if (Object.keys(sent).length === 0) refuse('nothing to change');
    const where = tx`project_id = ${l.production.id}::uuid and genre = ${genre as string} and segment = ${segment}`;
    const [now] = await tx<{ name: string | null; note: string | null; weight: number | null; colour: string | null }[]>`
      select name, note, weight, colour from design_anatomy where ${where} for update`;
    const next = {
      name: sent.name !== undefined ? sent.name : now?.name ?? null,
      note: sent.note !== undefined ? sent.note : now?.note ?? null,
      weight: sent.weight !== undefined ? sent.weight : now?.weight ?? null,
      colour: sent.colour !== undefined ? sent.colour : now?.colour ?? null,
    };
    if (next.name === null && next.note === null && next.weight === null && next.colour === null) {
      // All back to his: the row says nothing, so it goes; a field somebody else set meanwhile keeps it.
      await tx`delete from design_anatomy where ${where}
        ${sent.name === undefined ? tx`and name is null` : tx``} ${sent.note === undefined ? tx`and note is null` : tx``}
        ${sent.weight === undefined ? tx`and weight is null` : tx``} ${sent.colour === undefined ? tx`and colour is null` : tx``}`;
      return;
    }
    const row = { org_id: await orgOf(tx, l.production.id), project_id: l.production.id, genre: genre as string, segment, ...next, updated_by: userId };
    await tx`insert into design_anatomy ${tx(row)}
      on conflict (project_id, genre, segment) do update set ${tx({ ...sent, updated_by: userId })}, updated_at = now()`;
  }));

  app.get('/v1/scene-research/suggest', orgRoute(async ({ tx, request, reply }) => {
    const l = await load(tx, request.query);
    if ('error' in l) return reply.code(l.code).send({ error: l.error });
    const q = request.query as Record<string, unknown>;
    const at = l.film.scenes.findIndex((s) => s.key === q['scene']);
    if (at < 0) return reply.code(404).send({ error: 'That scene is not in this draft.' });
    const character = typeof q['character'] === 'string' ? q['character'] : '';
    return suggest(l.film, at, character);
  }));
}

class NotFound extends Error {}

/** The production's org, for a row's org_id: the transaction's org already, read rather than assumed. */
async function orgOf(tx: OrgTx, projectId: string): Promise<string> {
  const [p] = await tx<{ org_id: string }[]>`select org_id from projects where id = ${projectId}::uuid`;
  if (p === undefined) throw new Error(`impossible: production ${projectId} vanished inside its own transaction`);
  return p.org_id;
}
