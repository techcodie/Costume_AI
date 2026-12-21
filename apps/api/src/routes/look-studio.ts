/**
 * SIR'S 10 DECEMBER LOOK STUDIO — Scene Studio's fifth view, "Scene intelligence & Look studio" (0189). The contract is
 * apps/web/lib/look-studio.ts.
 *
 *   GET   /v1/look-studio?script=<id>                                  → LookStudio
 *   POST  /v1/look-studio/prompts?script=<id>   {sceneKey, characterId}  a prompt built from the look's brief  → LookStudio
 *   PATCH /v1/look-studio/prompts/:id?script=<id> {body?, locked?}       edit (in review), lock, unlock          → LookStudio
 *   POST  /v1/look-studio/prompts/:id/generate?script=<id>              the image service draws the look      → LookStudio
 *   POST  /v1/look-studio/renders/:id/tryon?script=<id>                 the look laid over the actor photo    → LookStudio
 *   POST  /v1/look-studio/board?script=<id>     {items: [{renderId, variant}]}  into the folder of looks       → LookStudio
 *   GET   /v1/look-studio/media/:kind/:id       kind = render | tryon | photo — the picture's bytes
 *
 * `?projectId=` is the production you are in (the web proxy stamps it), and the script is the one named or the newest
 * parsed draft — the same reading as Scene research, through the same loader (`load` in scene-research.ts).
 *
 * NOTHING ON THE FIRST STEP IS A MODEL'S. The scenes, their numbers, their time of day and who is on screen are the
 * parser's, through the breakdown; the costume each character wears is the derivation's span; what happens, why it
 * matters, light and emotion are what the designer typed into Scene research; the mood and the scene's own costume
 * brief are the stored analysis, sent with who wrote them. A field nobody has filled is null, never a guess.
 *
 * THE BRIEF BY CATEGORY is the designer's costume (`costumes`): the one anchored at this scene, or at the scene this
 * character's costume begins in — the change key's own anchor. Its outerwear, top, bottom and footwear slots, its
 * accessories and its colours are his six rows. Without one, the rows are empty and the analysis's garments for that
 * character are listed under their own label.
 *
 * WHAT IS SENT TO THE IMAGE SERVICE is the prompt the designer locked, and the built prompt names no character, no film
 * and no dialogue — the hairstyle generator's rule (routes/hairstyles.ts): nothing from the script leaves the studio
 * unless a person writes it in. The look is kept as an `image_generations` receipt over an `org_files` picture, so it
 * counts against the plan's monthly pictures like every other generated picture.
 *
 * THE TRY-ON IS A FLAT OVERLAY, as his is: the drawn look laid over the actor's photo. What is kept is which photo,
 * by its storage key, so a later headshot does not change an earlier try-on. Nothing is drawn or paid for.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { generationGate, payForImage } from '../billing/wallet.js';
import { extensionFor, pictureSize } from '../images/picture-type.js';
import { FakeImageRefused } from '../images/fake-image.js';
import { garmentsOf, type StoredItem } from '../images/garments.js';
import {
  drawBriefImage, drawFailure, ImageCapabilityMissing, ImageProviderUnavailable, ImageRefused, logNoPicture, noPictureSentence,
} from '../images/provider.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import type { HeadingCorrection } from '../breakdown/types.js';
import { UUID } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { IMAGE_GENERATION_NOT_SET_UP } from './hairstyles.js';
import { imageModelLabel } from './image-generations.js';
import { load, type Loaded } from './scene-research.js';

const SCENE_KEY = /^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$/;
const CHANGE_KEY = /^c:[^:]+:((?:p:[0-9a-f]{32})|(?:m:[0-9a-f]{16})|(?:a:[0-9]+))$/;
/** The shape storageKeyFor gives a production's picture — what a try-on may keep (look_renders_tryon_whole). */
const PRODUCTION_PICTURE = /^orgs\/[0-9a-f-]{36}\/projects\/[0-9a-f-]{36}\/[0-9a-f]{64}$/;
const MAX_BODY = 4000;
/** His page offers six prompts a character in a scene (`P0.list.length < 6`). */
export const MAX_LOOKS = 6;
const MAX_BOARD_ITEMS = 50;
const EXCERPT_LINES = 14;
const DRAWN = 1024;

/* ── the response (apps/web/lib/look-studio.ts mirrors these) ─────────────── */

export const CATEGORIES = ['outerwear', 'top', 'bottom', 'footwear', 'accessories', 'colour'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface LsLook {
  /** What the look is called: the designer's costume name, else the derivation's "costume N of M". */
  label: string;
  /** The designer's costume the rows were read from, or null when there is none. */
  costumeId: string | null;
  rows: Record<Category, string | null>;
  /** The look's colours as hex, from the costume or from what Scene research holds for this costume. */
  colours: string[];
  fabric: string | null;
  /** What the scene's analysis names for this character, worded by the model. Empty when it named nothing. */
  garments: string[];
  /** The garments the costume's look lists, each with its newest picture. Empty when there is no look yet. */
  wardrobe: LsGarment[];
}
/**
 * ONE GARMENT A COSTUME'S LOOK RECOMMENDS: the current entry of the looks extraction for this costume, read as the
 * costume page reads it, with the newest picture the costume page's own route drew of it. A garment is drawn through
 * that route (POST /v1/scripts/:id/images), so its checks, its prompt and its spend have one home.
 */
export interface LsGarment {
  /** The one thing to draw, which the costume page's route takes as `item`. Null when the entry names several. */
  item: string | null;
  /** The entry as the extraction wrote it ("purse or clutch"): read, never drawn. */
  label: string;
  /** Its newest picture, and which of that picture's prompt points a person changed (0239). */
  picture: { id: string; model: string; createdAt: string; pointsChanged: string[] } | null;
}
export interface LsCast {
  characterId: string; name: string; speaking: boolean; lines: number; changeKey: string | null;
  /** The span's id, which the costume's look and its garment pictures are stored under; null with no costume here. */
  costumeKey: string | null;
  look: LsLook;
}
export interface LsScene {
  key: string;
  /** The number the script prints, or null — a spec script prints none, and none is invented. */
  number: string | null;
  /** Where the scene sits in this draft, from 1. Ours, so the page marks it `#`. */
  position: number;
  slug: string; intExt: string | null; location: string | null; timeOfDay: string | null;
  /** `slug`/`intExt`/`location`/`timeOfDay` are the script's; a person's correction rides beside them (✎ Edit scene). */
  headingCorrection: HeadingCorrection | null; locationParts: string[]; timeOfDayRaw: string | null; timeOfDayInherited: boolean;
  mood: { label: string | null; declined: boolean } | null;
  /** The scene's costume brief as the analysis wrote it, and whether that analysis was the fake provider. */
  brief: { text: string | null; fake: boolean; model: string } | null;
  story: { happens: string | null; matters: string | null; light: string | null; emotion: string | null; intent: string | null };
  excerpt: { type: string; text: string }[];
  excerptMore: number;
  cast: LsCast[];
}
export interface LsRender {
  id: string; source: 'image_service' | 'sample_art'; modelLabel: string | null;
  /** The picture's `org_files` row — what the discussion room attaches when a look is shared there. */
  fileId: string;
  triedOn: boolean; triedOnAt: string | null; createdAt: string;
  /**
   * Whether the picture it was tried on is the character's photo NOW. A try-on keeps the photo it was fitted to, so
   * a changed photo — or the demo's drawn stand-in — is not called "the actor photo". Null when not tried on.
   */
  onCurrentPhoto: boolean | null;
}
export interface LsPrompt {
  id: string; sceneKey: string; characterId: string; lookNumber: number; body: string; edited: boolean;
  locked: boolean; lockedAt: string | null; referenceLabel: string; costumeId: string | null; render: LsRender | null;
}
export interface LsBoardItem { id: string; renderId: string; variant: 'look' | 'box'; promptId: string; sceneKey: string; characterId: string; lookNumber: number; addedAt: string }
export interface LookStudio {
  script: { id: string; filename: string } | null;
  title: string;
  archived: boolean;
  /**
   * Does the script print a number for any scene? Over its WHOLE breakdown, so
   * the web labels an unnumbered scene "no number" in a numbered script rather
   * than our count — and never reads the fact from the scenes listed here.
   */
  numbersScenes: boolean;
  scenes: LsScene[];
  characters: { id: string; name: string; photo: boolean }[];
  prompts: LsPrompt[];
  board: LsBoardItem[];
}

/* ── the prompt, built from the brief ─────────────────────────────────────── */

/** His three alternatives, for a second, third… look of the same character in the same scene. */
const ALTERNATIVES = [
  'a lighter, more worn version of the same garments',
  'a darker, heavier version with more layers',
  'a cleaner, more formal version',
];
const ROW_WORDS: Record<Exclude<Category, 'colour'>, string> = {
  outerwear: 'Outerwear', top: 'Top / inner', bottom: 'Bottom', footwear: 'Footwear', accessories: 'Accessories',
};
const SETTING: Record<string, string> = { INT: 'interior', EXT: 'exterior', 'INT/EXT': 'interior and exterior', 'EXT/INT': 'exterior and interior' };

/**
 * The words a look is drawn from. Built from the scene's setting and the look's brief only — no character, no film,
 * no dialogue (see the header). Each line is there only when its fact is.
 */
export function buildLookPrompt(scene: Pick<LsScene, 'intExt' | 'timeOfDay' | 'mood' | 'story'>, look: LsLook, lookNumber: number, designerNamed: boolean): string {
  const lines: string[] = ['Costume reference image for one character in a film scene.'];
  const setting = [scene.intExt === null ? null : SETTING[scene.intExt.toUpperCase()] ?? null, scene.timeOfDay?.toLowerCase() ?? null]
    .filter((x): x is string => x !== null && x !== '');
  const mood = scene.story.emotion ?? (scene.mood !== null && !scene.mood.declined ? scene.mood.label : null);
  const sceneLine = [
    setting.length > 0 ? `Scene: ${setting.join(', ')}.` : null,
    mood !== null && mood !== '' ? `Mood: ${mood.toLowerCase()}.` : null,
    scene.story.light !== null ? `Light: ${scene.story.light}.` : null,
  ].filter((x): x is string => x !== null);
  if (sceneLine.length > 0) lines.push(sceneLine.join(' '));
  if (designerNamed) lines.push(`Look: ${look.label}.`);
  const garments = (Object.keys(ROW_WORDS) as (keyof typeof ROW_WORDS)[])
    .flatMap((k) => (look.rows[k] === null ? [] : [`${ROW_WORDS[k]}: ${look.rows[k]}.`]));
  if (garments.length > 0) lines.push(garments.join(' '));
  if (look.colours.length > 0) lines.push(`Colours: ${look.colours.join(', ')}.`);
  if (look.fabric !== null) lines.push(`Fabric: ${look.fabric}.`);
  if (look.garments.length > 0) lines.push(`Garments the scene names: ${look.garments.join(', ')}.`);
  if (lookNumber > 1) lines.push(`Alternative ${lookNumber}: ${ALTERNATIVES[(lookNumber - 2) % ALTERNATIVES.length] ?? ALTERNATIVES[0]}.`);
  lines.push('Show the complete costume laid out on a plain white background, front view, no person, no text, soft even light.');
  const text = lines.join('\n');
  return text.length <= MAX_BODY ? text : `${text.slice(0, MAX_BODY - 1)}…`;
}

/* ── reading ──────────────────────────────────────────────────────────────── */

interface CostumeRow { id: string; character_id: string; scene_key: string; name: string; config: unknown }

const text = (v: unknown, max = 200): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t === '' ? null : t.slice(0, max);
};

function rowsOf(config: unknown): { rows: Record<Category, string | null>; colours: string[]; fabric: string | null } {
  const c = (config !== null && typeof config === 'object' ? config : {}) as Record<string, unknown>;
  const comp = (c['components'] !== null && typeof c['components'] === 'object' ? c['components'] : {}) as Record<string, unknown>;
  const colours = (c['colors'] !== null && typeof c['colors'] === 'object' ? c['colors'] : {}) as Record<string, unknown>;
  const fabric = (c['fabric'] !== null && typeof c['fabric'] === 'object' ? c['fabric'] : {}) as Record<string, unknown>;
  const acc = Array.isArray(c['accessories']) ? c['accessories'].flatMap((a) => { const t = text(a, 80); return t === null ? [] : [t]; }) : [];
  const hexes = ['primary', 'secondary', 'accent'].flatMap((k) => {
    const v = colours[k];
    return typeof v === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v) ? [v.toLowerCase()] : [];
  });
  const fab = [text(fabric['material'], 80), text(fabric['custom'], 80)].filter((x): x is string => x !== null);
  return {
    rows: {
      outerwear: text(comp['outerwear']), top: text(comp['top']), bottom: text(comp['bottom']), footwear: text(comp['footwear']),
      accessories: acc.length > 0 ? acc.join(', ') : null,
      colour: hexes.length > 0 ? hexes.join(' · ') : null,
    },
    colours: hexes,
    fabric: fab.length > 0 ? fab.join(', ') : null,
  };
}

const EMPTY_ROWS = (): Record<Category, string | null> => ({ outerwear: null, top: null, bottom: null, footwear: null, accessories: null, colour: null });

/** A stored garment picture, as the wardrobe reads it. */
export interface WardrobePicture {
  id: string; costume_key: string; item: string; model: string; created_at: string;
  /** 0239: which of the picture's prompt points a person changed; empty for none. */
  points_changed: string[];
}

/**
 * Each costume's garments, from its current looks row, with the newest garment picture of each — found under the
 * entry's unit or its label, since the costume page's route accepts and stores either. Pure: the two reads are
 * `readWardrobe`'s. An entry is listed once, by what is drawn; `pictures` must already exclude condition states and
 * whole-costume plates.
 */
export function wardrobeFrom(
  looks: readonly { costume_key: string; items: readonly StoredItem[] }[],
  pictures: readonly WardrobePicture[],
): Map<string, LsGarment[]> {
  // One key, built in one place: a unit separator, because a garment's name has spaces in it.
  const pictureKey = (costumeKey: string, item: string): string => `${costumeKey}\u001f${item}`;
  const newest = new Map<string, WardrobePicture>();
  const newer = (a: WardrobePicture | undefined, b: WardrobePicture | undefined): WardrobePicture | undefined =>
    a === undefined ? b : b === undefined ? a : a.created_at > b.created_at || (a.created_at === b.created_at && a.id > b.id) ? a : b;
  for (const p of pictures) {
    const k = pictureKey(p.costume_key, p.item);
    newest.set(k, newer(newest.get(k), p) ?? p);
  }
  const out = new Map<string, LsGarment[]>();
  for (const look of looks) {
    const seen = new Set<string>();
    const list: LsGarment[] = [];
    for (const g of garmentsOf(look.items)) {
      const id = g.unit ?? g.label;
      if (seen.has(id)) continue;
      seen.add(id);
      const found = newer(g.unit === null ? undefined : newest.get(pictureKey(look.costume_key, g.unit)), newest.get(pictureKey(look.costume_key, g.label)));
      list.push({
        item: g.unit, label: g.label,
        picture: found === undefined ? null : { id: found.id, model: found.model, createdAt: found.created_at, pointsChanged: found.points_changed },
      });
    }
    out.set(look.costume_key, list);
  }
  return out;
}

/** The two reads behind `wardrobeFrom`, by the derived costume keys (which survive a re-parse). */
async function readWardrobe(tx: OrgTx, scriptId: string, costumeKeys: readonly string[]): Promise<Map<string, LsGarment[]>> {
  if (costumeKeys.length === 0) return new Map();
  const keys = [...costumeKeys];
  const looks = await tx<{ costume_key: string; items: StoredItem[] }[]>`
    select costume_key, items from costume_looks
    where script_id = ${scriptId}::uuid and is_current and costume_key = any(${keys}::text[])`;
  const pictures = await tx<WardrobePicture[]>`
    select distinct on (costume_key, item) id, costume_key, item, model, to_json(created_at)#>>'{}' as created_at, points_changed
    from costume_images
    where script_id = ${scriptId}::uuid and costume_key = any(${keys}::text[])
      and scope = 'garment' and state_name is null and item is not null
    order by costume_key, item, created_at desc, id desc`;
  return wardrobeFrom(looks, pictures);
}

export async function readStudio(tx: OrgTx, loaded: Loaded, projectId: string): Promise<LookStudio> {
  const { body, breakdown, spanOf } = loaded;
  const [project] = await tx<{ title: string }[]>`select title from projects where id = ${projectId}::uuid`;
  const prompts = await readPrompts(tx, projectId);
  const board = await readBoard(tx, projectId);
  const photoRows = await tx<{ character_id: string }[]>`
    select cp.character_id from character_profiles cp join characters c on c.id = cp.character_id
    where c.project_id = ${projectId}::uuid and cp.photo_storage_key is not null`;
  const photos = new Set(photoRows.map((r) => r.character_id));
  if (body.script === null) {
    return { script: null, title: project?.title ?? '', archived: body.archived, numbersScenes: false, scenes: [], characters: [], prompts, board };
  }

  const roster = await tx<{ id: string; normalized: string }[]>`select id, normalized from characters where project_id = ${projectId}::uuid`;
  const normalizedOf = new Map(roster.map((r) => [r.id, r.normalized.trim().toUpperCase()]));
  // Approved before draft, then the first made: a stated order, so the same costume is read every time.
  const costumes = await tx<CostumeRow[]>`
    select id, character_id, scene_key, name, config from costumes
    where project_id = ${projectId}::uuid and scene_key is not null
    order by (status = 'approved') desc, created_at asc, id asc`;
  const costumeAt = new Map<string, CostumeRow>();
  for (const c of costumes) {
    const k = `${c.character_id}|${c.scene_key}`;
    if (!costumeAt.has(k)) costumeAt.set(k, c);
  }
  const researchOf = new Map(body.costumes.map((c) => [c.id, c]));
  const emotionLabel = new Map(body.vocab.emotions.map((e) => [e.key, e.label]));
  const intentLabel = new Map(body.vocab.intents.map((i) => [i.key, i.label]));
  const rawOf = new Map(breakdown.map((s, i) => [breakdownKeyOf(s), { s, position: i + 1 }]));
  /* Scene Research names a costume by its CHANGE; its look and garment pictures are stored under its SPAN (Loaded.spanOf).
     Every change Scene Research names comes from those same spans, so one without a span is a broken invariant. */
  const spanIdOf = (change: string): string => {
    const id = spanOf.get(change);
    if (id === undefined) throw new Error(`impossible: Scene Research named costume ${change}, which its own spans do not hold`);
    return id;
  };
  const wardrobeOf = await readWardrobe(tx, body.script.id,
    [...new Set(body.scenes.flatMap((sr) => sr.looks.flatMap((l) => (l.costumeId === null ? [] : [spanIdOf(l.costumeId)]))))]);

  const scenes: LsScene[] = body.scenes.map((sr) => {
    const raw = rawOf.get(sr.key);
    if (raw === undefined) throw new Error(`impossible: Scene research named ${sr.key}, which the breakdown it read does not hold`);
    const { s, position } = raw;
    const meta = (s.metadata ?? null) as { costumeBrief?: unknown; provider?: unknown; model?: unknown; garments?: unknown } | null;
    const analysed = Array.isArray(meta?.garments) ? (meta?.garments as unknown[]) : [];
    const cast: LsCast[] = sr.characters.map((ch) => {
      const changeKey = sr.looks.find((l) => l.characterId === ch.id)?.costumeId ?? null;
      const costumeKey = changeKey === null ? null : spanIdOf(changeKey);
      const startsAt = changeKey === null ? null : CHANGE_KEY.exec(changeKey)?.[1] ?? null;
      const costume = costumeAt.get(`${ch.id}|${sr.key}`) ?? (startsAt === null ? undefined : costumeAt.get(`${ch.id}|${startsAt}`));
      const fromCostume = costume === undefined ? null : rowsOf(costume.config);
      const research = changeKey === null ? undefined : researchOf.get(changeKey);
      const researchColours = [research?.attrs.colour ?? null, research?.attrs.accent ?? null].filter((x): x is string => x !== null);
      const colours = fromCostume !== null && fromCostume.colours.length > 0 ? fromCostume.colours : researchColours.map((h) => h.toLowerCase());
      const rows = fromCostume?.rows ?? EMPTY_ROWS();
      if (rows.colour === null && colours.length > 0) rows.colour = colours.join(' · ');
      const who = normalizedOf.get(ch.id) ?? ch.name.toUpperCase();
      const garments = analysed.flatMap((g) => {
        const o = (g !== null && typeof g === 'object' ? g : {}) as Record<string, unknown>;
        const owner = typeof o['character'] === 'string' ? o['character'].trim().toUpperCase() : '';
        const item = text(o['item'], 80);
        return owner === who && item !== null ? [item] : [];
      });
      const label = costume?.name ?? (research === undefined ? 'no costume set' : research.name.split(' · ').slice(1).join(' · ') || research.name);
      return {
        characterId: ch.id, name: ch.name, speaking: ch.speaking, lines: ch.lines, changeKey, costumeKey,
        look: {
          label, costumeId: costume?.id ?? null, rows, colours, fabric: fromCostume?.fabric ?? research?.attrs.fabric ?? null,
          garments: [...new Set(garments)], wardrobe: costumeKey === null ? [] : wardrobeOf.get(costumeKey) ?? [],
        },
      };
    });
    const elements = (s.bodyElements ?? []) as { type: string; text: string }[];
    return {
      key: sr.key,
      number: s.displayNumber !== null && s.displayNumber !== '' ? s.displayNumber : null,
      position, slug: sr.slug, intExt: sr.intExt, location: s.location ?? null, timeOfDay: sr.timeOfDay,
      headingCorrection: sr.headingCorrection, locationParts: s.locationParts ?? [], timeOfDayRaw: sr.timeOfDayRaw, timeOfDayInherited: sr.timeOfDayInherited,
      mood: sr.mood,
      brief: meta === null ? null : {
        text: typeof meta.costumeBrief === 'string' && meta.costumeBrief.trim() !== '' ? meta.costumeBrief : null,
        fake: meta.provider === 'fake',
        model: `${typeof meta.provider === 'string' ? meta.provider : ''}/${typeof meta.model === 'string' ? meta.model : ''}`,
      },
      story: {
        happens: sr.input.drama, matters: sr.input.takeaway, light: sr.input.light,
        emotion: sr.input.emotion === null ? null : emotionLabel.get(sr.input.emotion) ?? sr.input.emotion,
        intent: sr.input.intent === null ? null : intentLabel.get(sr.input.intent) ?? sr.input.intent,
      },
      excerpt: elements.slice(0, EXCERPT_LINES).map((e) => ({ type: e.type, text: e.text })),
      excerptMore: Math.max(0, elements.length - EXCERPT_LINES),
      cast,
    };
  });

  const named = new Map<string, string>();
  for (const sc of scenes) for (const c of sc.cast) if (!named.has(c.characterId)) named.set(c.characterId, c.name);
  return {
    script: body.script, title: project?.title ?? '', archived: body.archived,
    numbersScenes: breakdown.some((s) => s.displayNumber !== null && s.displayNumber !== ''),
    scenes,
    characters: [...named].map(([id, name]) => ({ id, name, photo: photos.has(id) })),
    prompts, board,
  };
}

interface PromptRow {
  id: string; scene_key: string; character_id: string; look_number: number; body: string; edited: boolean;
  locked_at: Date | null; reference_label: string; costume_id: string | null;
  render_id: string | null; source: 'image_service' | 'sample_art' | null; model: string | null; file_id: string | null;
  tried_on_at: Date | null; render_at: Date | null; on_current_photo: boolean | null;
}

async function readPrompts(tx: OrgTx, projectId: string): Promise<LsPrompt[]> {
  const rows = await tx<PromptRow[]>`
    select p.id, p.scene_key, p.character_id, p.look_number, p.body, p.edited, p.locked_at, p.reference_label, p.costume_id,
           r.id as render_id, r.source, g.model, r.file_id, r.tried_on_at, r.created_at as render_at,
           case when r.tryon_photo_key is null then null else coalesce(cp.photo_storage_key = r.tryon_photo_key, false) end as on_current_photo
    from look_prompts p
    left join look_renders r on r.prompt_id = p.id
    left join image_generations g on g.id = r.generation_id
    left join character_profiles cp on cp.character_id = p.character_id
    where p.project_id = ${projectId}::uuid
    order by p.scene_key, p.character_id, p.look_number`;
  return rows.map((r) => ({
    id: r.id, sceneKey: r.scene_key, characterId: r.character_id, lookNumber: r.look_number, body: r.body, edited: r.edited,
    locked: r.locked_at !== null, lockedAt: r.locked_at === null ? null : new Date(r.locked_at).toISOString(),
    referenceLabel: r.reference_label, costumeId: r.costume_id,
    render: r.render_id === null || r.source === null || r.render_at === null || r.file_id === null ? null : {
      id: r.render_id, source: r.source, modelLabel: r.model === null ? null : imageModelLabel(r.model), fileId: r.file_id,
      triedOn: r.tried_on_at !== null, triedOnAt: r.tried_on_at === null ? null : new Date(r.tried_on_at).toISOString(),
      createdAt: new Date(r.render_at).toISOString(), onCurrentPhoto: r.on_current_photo,
    },
  }));
}

async function readBoard(tx: OrgTx, projectId: string): Promise<LsBoardItem[]> {
  const rows = await tx<{ id: string; render_id: string; variant: 'look' | 'box'; prompt_id: string; scene_key: string; character_id: string; look_number: number; created_at: Date }[]>`
    select b.id, b.render_id, b.variant, p.id as prompt_id, p.scene_key, p.character_id, p.look_number, b.created_at
    from look_board_items b join look_renders r on r.id = b.render_id join look_prompts p on p.id = r.prompt_id
    where b.project_id = ${projectId}::uuid
    order by b.created_at, b.id`;
  return rows.map((r) => ({
    id: r.id, renderId: r.render_id, variant: r.variant, promptId: r.prompt_id, sceneKey: r.scene_key,
    characterId: r.character_id, lookNumber: r.look_number, addedAt: new Date(r.created_at).toISOString(),
  }));
}

/** The bytes' own picture type, so a photo is served as what it is. */
function pictureType(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return 'image/gif';
  if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return 'application/octet-stream';
}

export function registerLookStudio(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const writer = (role: string): boolean => role !== 'viewer' && role !== 'guest';
  const READ_ONLY = 'Your role on this studio reads the Look studio and changes nothing in it.';

  /** The loader, answered as a reply when it fails. */
  const studio = async (tx: OrgTx, query: unknown): Promise<{ loaded: Loaded; projectId: string } | { code: 400 | 404; error: string }> => {
    const loaded = await load(tx, query);
    if ('code' in loaded) return loaded;
    return { loaded, projectId: loaded.production.id };
  };

  app.get('/v1/look-studio', orgRoute(async ({ tx, request, reply }) => {
    const got = await studio(tx, request.query);
    if ('code' in got) return reply.code(got.code).send({ error: got.error });
    return readStudio(tx, got.loaded, got.projectId);
  }));

  app.post('/v1/look-studio/prompts', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership.role)) return reply.code(403).send({ error: READ_ONLY });
    const got = await studio(tx, request.query);
    if ('code' in got) return reply.code(got.code).send({ error: got.error });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(b).filter((k) => k !== 'sceneKey' && k !== 'characterId');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const sceneKey = typeof b['sceneKey'] === 'string' && SCENE_KEY.test(b['sceneKey']) ? b['sceneKey'] : null;
    const characterId = typeof b['characterId'] === 'string' && UUID.test(b['characterId']) ? b['characterId'] : null;
    if (sceneKey === null || characterId === null) return reply.code(400).send({ error: 'sceneKey (a p:/m:/a: key) and characterId (a uuid) are required' });

    const current = await readStudio(tx, got.loaded, got.projectId);
    const scene = current.scenes.find((s) => s.key === sceneKey);
    if (scene === undefined) return reply.code(404).send({ error: 'That scene is not in this draft.' });
    const member = scene.cast.find((c) => c.characterId === characterId);
    if (member === undefined) return reply.code(404).send({ error: 'That character is not on screen in this scene.' });

    // One writer at a time for this character in this scene, so two clicks cannot take the same look number.
    await tx`select pg_advisory_xact_lock(hashtext(${`look_prompts|${got.projectId}|${sceneKey}|${characterId}`}))`;
    const [n] = await tx<{ n: number }[]>`
      select coalesce(max(look_number), 0)::int as n from look_prompts
      where project_id = ${got.projectId}::uuid and scene_key = ${sceneKey} and character_id = ${characterId}::uuid`;
    const next = (n?.n ?? 0) + 1;
    if (next > MAX_LOOKS) return reply.code(409).send({ error: `A character holds up to ${MAX_LOOKS} looks in one scene.` });
    const body = buildLookPrompt(scene, member.look, next, member.look.costumeId !== null);
    await tx`
      insert into look_prompts (org_id, project_id, scene_key, character_id, costume_id, reference_label, look_number, body, edited, created_by)
      values (${membership.orgId}, ${got.projectId}::uuid, ${sceneKey}, ${characterId}::uuid, ${member.look.costumeId}, ${member.look.label.slice(0, 200)},
              ${next}, ${body}, false, ${membership.userId}::uuid)`;
    return reply.code(201).send(await readStudio(tx, got.loaded, got.projectId));
  }));

  app.patch('/v1/look-studio/prompts/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership.role)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const got = await studio(tx, request.query);
    if ('code' in got) return reply.code(got.code).send({ error: got.error });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'prompt not found' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(b).filter((k) => k !== 'body' && k !== 'locked');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const hasBody = b['body'] !== undefined;
    const hasLock = b['locked'] !== undefined;
    if (!hasBody && !hasLock) return reply.code(400).send({ error: 'Send the prompt’s words, or whether it is locked.' });
    if (hasLock && typeof b['locked'] !== 'boolean') return reply.code(400).send({ error: 'locked is true or false' });
    const words = hasBody && typeof b['body'] === 'string' ? b['body'].trim() : null;
    if (hasBody && (words === null || words === '' || words.length > MAX_BODY)) {
      return reply.code(400).send({ error: `A prompt holds 1 to ${MAX_BODY} characters.` });
    }

    const [p] = await tx<{ id: string; body: string; locked_at: Date | null; rendered: boolean }[]>`
      select p.id, p.body, p.locked_at, exists (select 1 from look_renders r where r.prompt_id = p.id) as rendered
      from look_prompts p where p.id = ${id}::uuid and p.project_id = ${got.projectId}::uuid for update`;
    if (p === undefined) return reply.code(404).send({ error: 'prompt not found' });
    if (words !== null) {
      if (p.locked_at !== null && b['locked'] !== false) return reply.code(409).send({ error: 'This prompt is locked. Unlock it to change its words.' });
      if (words !== p.body) await tx`update look_prompts set body = ${words}, edited = true, updated_at = now() where id = ${id}::uuid`;
    }
    if (b['locked'] === true && p.locked_at === null) {
      await tx`update look_prompts set locked_at = now(), locked_by = ${membership.userId}::uuid, updated_at = now() where id = ${id}::uuid`;
    }
    if (b['locked'] === false && p.locked_at !== null) {
      // The look it drew keeps the words it was drawn from; changing them now would make the pair a lie.
      if (p.rendered) return reply.code(409).send({ error: 'This prompt has drawn its look, so its words stay as they are. Make another look instead.' });
      await tx`update look_prompts set locked_at = null, locked_by = null, updated_at = now() where id = ${id}::uuid`;
    }
    return readStudio(tx, got.loaded, got.projectId);
  }));

  app.post('/v1/look-studio/prompts/:id/generate', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    if (!writer(membership.role)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const got = await studio(tx, request.query);
    if ('code' in got) return reply.code(got.code).send({ error: got.error });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'prompt not found' });
    // Asked before anything is spent: the trigger on org_files would refuse the picture too, but only after it was paid for.
    if (got.loaded.production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    // Held for the whole draw, so a second click waits and then finds the look already drawn.
    const [p] = await tx<{ id: string; body: string; look_number: number; locked_at: Date | null; rendered: boolean }[]>`
      select p.id, p.body, p.look_number, p.locked_at, exists (select 1 from look_renders r where r.prompt_id = p.id) as rendered
      from look_prompts p where p.id = ${id}::uuid and p.project_id = ${got.projectId}::uuid for update`;
    if (p === undefined) return reply.code(404).send({ error: 'prompt not found' });
    if (p.locked_at === null) return reply.code(409).send({ error: 'Lock the prompt first: a look is drawn from words somebody has agreed.' });
    if (p.rendered) return reply.code(409).send({ error: 'This prompt has already drawn its look.' });

    const gate = await generationGate(tx);
    if (gate.kind === 'refused') return reply.code(402).send(gate.refusal);
    const failure = drawFailure();
    let image;
    try {
      image = await drawBriefImage({ prompt: p.body, size: '1024x1024', reference: null, failure });
    } catch (error) {
      if (error instanceof ImageProviderUnavailable) return reply.code(503).send({ error: 'image_provider_unavailable', message: IMAGE_GENERATION_NOT_SET_UP.replace('no hairstyle', 'no look') });
      if (error instanceof ImageCapabilityMissing) return reply.code(409).send({ error: 'image_capability_missing', message: error.message });
      if (error instanceof ImageRefused || error instanceof FakeImageRefused) {
        return reply.code(422).send({ error: 'image_refused', message: 'The image service declined to draw this, so nothing was kept. Make another look with different words.' });
      }
      throw error;
    }
    if (image === null) {
      // The service's own words are the platform's: logged for the platform team, never sent to a studio.
      logNoPicture(request.log, failure);
      return reply.code(502).send({ error: 'image_provider_failed', message: noPictureSentence(failure) });
    }
    await recordUsage({ kind: 'image', inputTokens: image.inputTokens, outputTokens: image.outputTokens, costUsd: image.costUsd });
    const got2 = pictureSize(image.bytes);
    if (got2 === null || got2.width !== DRAWN || got2.height !== DRAWN) {
      return reply.code(502).send({ error: 'image_wrong_size', message: 'The image service returned a picture of the wrong size, so it was not kept.' });
    }
    const sha = createHash('sha256').update(image.bytes).digest('hex');
    const key = storageKeyFor(membership.orgId, got.projectId, sha);
    await storage.put(key, image.bytes, image.contentType);
    const [file] = await tx<{ id: string }[]>`
      insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${membership.orgId}, ${got.projectId}::uuid, 'picture', ${key}, ${sha}, ${image.bytes.length}, ${image.contentType}, ${`look-${p.look_number}.${extensionFor(image.contentType)}`}, ${membership.userId})
      returning id`;
    if (file === undefined) throw new Error('org_files insert returned no row');
    const [generation] = await tx<{ id: string }[]>`
      insert into image_generations (org_id, brief_id, file_id, model, size, prompt, input_tokens, output_tokens, cost_usd, created_by)
      values (${membership.orgId}, null, ${file.id}::uuid, ${image.model}, ${String(DRAWN)}, ${p.body},
              ${image.inputTokens}, ${image.outputTokens}, ${image.costUsd}, ${membership.userId}::uuid)
      returning id`;
    if (generation === undefined) throw new Error('image_generations insert returned no row');
    await payForImage(tx, gate, 'A look in the Look studio');
    await tx`
      insert into look_renders (org_id, project_id, prompt_id, file_id, source, generation_id, prompt, created_by)
      values (${membership.orgId}, ${got.projectId}::uuid, ${p.id}::uuid, ${file.id}::uuid, 'image_service', ${generation.id}::uuid, ${p.body}, ${membership.userId}::uuid)`;
    return reply.code(201).send(await readStudio(tx, got.loaded, got.projectId));
  }));

  app.post('/v1/look-studio/renders/:id/tryon', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership.role)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const got = await studio(tx, request.query);
    if ('code' in got) return reply.code(got.code).send({ error: got.error });
    if (!UUID.test(id)) return reply.code(404).send({ error: 'look not found' });
    const [r] = await tx<{ id: string; photo_key: string | null }[]>`
      select r.id, cp.photo_storage_key as photo_key
      from look_renders r join look_prompts p on p.id = r.prompt_id
      left join character_profiles cp on cp.character_id = p.character_id
      where r.id = ${id}::uuid and r.project_id = ${got.projectId}::uuid`;
    if (r === undefined) return reply.code(404).send({ error: 'look not found' });
    if (r.photo_key === null) return reply.code(409).send({ error: 'This character has no actor photo yet. Add one on the character’s page, then try the look on.' });
    if (!PRODUCTION_PICTURE.test(r.photo_key)) return reply.code(409).send({ error: 'The actor photo is kept where a try-on cannot point at it. Upload it again on the character’s page.' });
    await tx`update look_renders set tryon_photo_key = ${r.photo_key}, tried_on_at = now() where id = ${id}::uuid`;
    return readStudio(tx, got.loaded, got.projectId);
  }));

  app.post('/v1/look-studio/board', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership.role)) return reply.code(403).send({ error: READ_ONLY });
    const got = await studio(tx, request.query);
    if ('code' in got) return reply.code(got.code).send({ error: got.error });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const items = Array.isArray(b['items']) ? b['items'] : null;
    if (items === null || items.length === 0 || items.length > MAX_BOARD_ITEMS) {
      return reply.code(400).send({ error: `items is a list of 1 to ${MAX_BOARD_ITEMS} {renderId, variant}` });
    }
    const wanted: { renderId: string; variant: 'look' | 'box' }[] = [];
    for (const raw of items) {
      const o = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const renderId = typeof o['renderId'] === 'string' && UUID.test(o['renderId']) ? o['renderId'] : null;
      const variant = o['variant'] === 'look' || o['variant'] === 'box' ? o['variant'] : null;
      if (renderId === null || variant === null) return reply.code(400).send({ error: 'each item is {renderId: uuid, variant: look | box}' });
      wanted.push({ renderId, variant });
    }
    for (const w of wanted) {
      const [r] = await tx<{ tried: boolean }[]>`
        select tried_on_at is not null as tried from look_renders where id = ${w.renderId}::uuid and project_id = ${got.projectId}::uuid`;
      if (r === undefined) return reply.code(404).send({ error: 'look not found' });
      if (w.variant === 'box' && !r.tried) return reply.code(409).send({ error: 'Try the look on before its Look BOX goes into the folder.' });
      await tx`
        insert into look_board_items (org_id, project_id, render_id, variant, added_by)
        values (${membership.orgId}, ${got.projectId}::uuid, ${w.renderId}::uuid, ${w.variant}, ${membership.userId}::uuid)
        on conflict (render_id, variant) do nothing`;
    }
    return readStudio(tx, got.loaded, got.projectId);
  }));

  app.get('/v1/look-studio/media/:kind/:id', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    const q = (request.query ?? {}) as Record<string, unknown>;
    const projectId = typeof q['projectId'] === 'string' && UUID.test(q['projectId']) ? q['projectId'] : null;
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if (!UUID.test(id) || (kind !== 'render' && kind !== 'tryon' && kind !== 'photo')) return reply.code(404).send({ error: 'picture not found' });
    let key: string | null = null;
    let immutable = true;
    if (kind === 'render') {
      const [r] = await tx<{ key: string }[]>`
        select f.storage_key as key from look_renders r join org_files f on f.id = r.file_id
        where r.id = ${id}::uuid and r.project_id = ${projectId}::uuid`;
      key = r?.key ?? null;
    } else if (kind === 'tryon') {
      const [r] = await tx<{ key: string | null }[]>`
        select tryon_photo_key as key from look_renders where id = ${id}::uuid and project_id = ${projectId}::uuid`;
      key = r?.key ?? null;
    } else {
      const [r] = await tx<{ key: string | null }[]>`
        select cp.photo_storage_key as key from character_profiles cp join characters c on c.id = cp.character_id
        where cp.character_id = ${id}::uuid and c.project_id = ${projectId}::uuid`;
      key = r?.key ?? null;
      // The current headshot can be replaced, so it is never cached as if it could not.
      immutable = false;
    }
    if (key === null) return reply.code(404).send({ error: 'picture not found' });
    try {
      const bytes = await storage.get(key);
      return reply.header('content-type', pictureType(bytes))
        .header('cache-control', immutable ? 'private, max-age=31536000, immutable' : 'private, no-cache')
        .send(Buffer.from(bytes));
    } catch {
      return reply.code(409).send({ error: 'The picture is recorded and its bytes are missing from storage.' });
    }
  }));
}
