/**
 * WHAT A PRODUCTION'S COSTUME DESIGN PROPOSAL SHOWS ABOUT IT (preview36 layer
 * 20 `pwProposal`, made a profile tab by layer 23), read fresh from the API
 * every time the proposal is opened or printed.
 *
 * The designer's own words and choices — the intro, the sections switched
 * off, the references picked, the timeline and whether it was sent — are kept
 * in this browser (`ProposalDoc`, lib/project-preview.ts). Nothing read here
 * is kept there, so the proposal never shows a stale cast or budget.
 *
 * Each part is read on its own and fails on its own. A part that could not be
 * read says so; a part with nothing in it says why. Neither looks like the
 * other, and neither looks like an empty list.
 *
 * Update 5, Prompt 13e completes what Update 4 left out, from one read of
 * the server's own sums (`GET /v1/projects/:id/proposal-figures`): looks and
 * garments per character and per scene, the cost per character from the
 * budget plan's lines — PER CURRENCY, never added across currencies — and the
 * looks still to review. The page adds nothing up itself.
 *
 * What the design showed that is still NOT here, and why:
 *   - "Scene Generator" scenes: the scenes are the parser's (CLAUDE.md's
 *     first rule); nothing generates scenes.
 *
 * Server-only (it reads the session cookie through `lib/proxy.ts`).
 */
import type { Amount } from './amounts';
import type { LookSketchFacts } from './look-sketch';
import type { Scene, Session } from './api';
import { headingLabel } from './heading-correction';
import { CATEGORY_LABEL, type PlanView } from './budget-plan';
import { sceneLabel } from './character-script';
import { printsSceneNumbers } from './scene-frame';
import { money } from './money';
import {
  currentScript, housePlaceLine, loadActors, loadCharacters, loadHouses, loadScenes, loadScripts, type ProjectSummary,
} from './project-profile';
import { apiFetch } from './proxy';
import { breakdownKeyOf } from './scene-keys';
import type { RequestCard } from './tailor-requests';

export type Part<T> = { state: 'ok'; value: T } | { state: 'unread' } | { state: 'none'; why: string };

export interface ProposalCharacter { id: string; name: string; actor: string | null; scenes: number; costumes: number }
export interface ProposalScene { key: string; label: string; ours: boolean; slug: string; speaking: string[] }
export interface ProposalBudget {
  allocated: string | null;
  planned: string;
  projected: string | null;
  invoiced: string;
  costumes: number;
  byCategory: { label: string; amount: string }[];
}
export interface ProposalImage { id: string; url: string; board: string; note: string | null }


/** The server's sums for the proposal (13e), joined to the page's scenes and cast by identity. */
export interface ProposalFigures {
  /** Per roster character, by id. A plain record: this crosses from the server to the page. */
  characters: Record<string, {
    looks: number; garments: number; cost: Amount[];
    /** The character's first look, with its review picture where one was added and its sketch facts (13h). */
    firstLook: { costumeId: string; name: string; pictureFileId: string | null; sketch: LookSketchFacts } | null;
  }>;
  /** Costume changes whose cue no roster character carries, with their amounts. */
  unmatchedCost: { character: string; cost: Amount[] }[];
  /** Per scene, by its derived key. */
  scenes: Record<string, { looks: { costumeId: string; name: string; characterId: string }[]; garments: number }>;
  looks: number;
  garments: number;
  toReview: { costumeId: string; name: string; characterId: string; characterName: string | null; status: 'waiting' | 'changes' }[];
}

export interface ProposalData {
  project: { id: string; title: string; typeLabel: string | null; genre: string[]; director: string | null; coverUrl: string | null };
  /** The signed-in member's name, as "Prepared by". */
  preparedBy: string | null;
  /** The studio's name (the organisation), for sir's 7 December Send proposal; null when it could not be read. */
  studio: string | null;
  house: Part<{ id: string; name: string; place: string }>;
  cast: Part<ProposalCharacter[]>;
  scenes: Part<{ scriptName: string; scenes: ProposalScene[] }>;
  budget: Part<ProposalBudget>;
  tailors: Part<{ id: string; name: string; requests: number }[]>;
  /** Every stored image on this production's boards, to pick references from. */
  images: Part<ProposalImage[]>;
  palette: Part<{ word: string; hex: string | null }[]>;
  /** Looks, garments, cost per character and looks to review (13e). */
  figures: Part<ProposalFigures>;
}

interface FiguresRead {
  characters: { characterId: string; looks: number; garments: number; cost: Amount[]; firstLook: ProposalFigures['characters'][string]['firstLook'] }[];
  unmatchedCost: { character: string; cost: Amount[] }[];
  scenes: { key: string; looks: { costumeId: string; name: string; characterId: string }[]; garments: number }[];
  looks: number;
  garments: number;
  toReview: ProposalFigures['toReview'];
}

async function get<T>(session: Session, path: string): Promise<T | null> {
  try {
    const r = await apiFetch<T>(session, path);
    return r.ok ? r.body : null;
  } catch {
    return null;
  }
}

const ok = <T>(value: T): Part<T> => ({ state: 'ok', value });
const UNREAD = { state: 'unread' } as const;

interface BoardRead { name: string; images: { id: string; url: string | null; available: boolean; note: string | null; backOfImageId: string | null }[] }

export async function loadProposal(session: Session, p: ProjectSummary): Promise<ProposalData> {
  const [me, houses, characters, actors, scripts, requests, boards, palette, figuresRead] = await Promise.all([
    get<{ displayName: string | null; email: string; orgName: string | null }>(session, '/v1/me'),
    p.houseId === null ? Promise.resolve(null) : loadHouses(session),
    loadCharacters(session, p.id),
    loadActors(session),
    loadScripts(session, p.id),
    get<{ requests?: RequestCard[] }>(session, `/v1/projects/${p.id}/tailor-requests`),
    get<{ moodboards?: BoardRead[] }>(session, `/v1/projects/${p.id}/moodboards`),
    get<{ palette: { colours: { word: string; hex: string | null }[] } | null }>(session, `/v1/projects/${p.id}/palette`),
    get<FiguresRead>(session, `/v1/projects/${p.id}/proposal-figures`),
  ]);

  let house: ProposalData['house'];
  if (p.houseId === null) house = { state: 'none', why: 'No production house is set for this production.' };
  else if (houses === null || !houses.ok) house = UNREAD;
  else {
    const h = houses.value.find((x) => x.id === p.houseId);
    house = h === undefined ? UNREAD : ok({ id: h.id, name: h.name, place: housePlaceLine(h) });
  }

  /* Who plays whom, by the character's id: the link your team made. */
  const actorOf = new Map<string, string>();
  if (actors.ok) for (const a of actors.value) for (const c of a.castAs) if (c.projectId === p.id) actorOf.set(c.characterId, a.name);
  const cast: ProposalData['cast'] = !characters.ok ? UNREAD
    : characters.value.length === 0 ? { state: 'none', why: 'No characters yet: they come from the script, as the parser reads it.' }
      : ok(characters.value.map((c) => ({
        id: c.id, name: c.canonicalName, actor: actorOf.get(c.id) ?? null, scenes: c.sceneCount, costumes: c.costumeCount,
      })));

  const script = scripts.ok ? currentScript(scripts.value) : undefined;
  let scenes: ProposalData['scenes'];
  let budget: ProposalData['budget'];
  if (!scripts.ok) {
    scenes = UNREAD;
    budget = UNREAD;
  } else if (script === undefined) {
    scenes = { state: 'none', why: 'No script has been read yet, so there are no scenes.' };
    budget = { state: 'none', why: 'A budget plan is built on the script’s costumes, so it starts once the script is in.' };
  } else {
    const [read, plan] = await Promise.all([
      loadScenes(session, p.id, script.id),
      get<PlanView>(session, `/v1/scripts/${script.id}/budget-plan?projectId=${p.id}`),
    ]);
    scenes = !read.ok ? UNREAD : ok({ scriptName: script.filename, scenes: read.value.map((s) => toScene(s, printsSceneNumbers(read.value))) });
    budget = plan === null ? UNREAD : toBudget(plan);
  }

  const byWorkshop = new Map<string, { id: string; name: string; requests: number }>();
  for (const q of requests?.requests ?? []) {
    const at = byWorkshop.get(q.vendor.id) ?? { id: q.vendor.id, name: q.vendor.name, requests: 0 };
    at.requests += 1;
    byWorkshop.set(q.vendor.id, at);
  }
  const tailors: ProposalData['tailors'] = requests === null ? UNREAD
    : byWorkshop.size === 0 ? { state: 'none', why: 'No work has been sent to a tailor for this production yet.' }
      : ok([...byWorkshop.values()]);

  /* A back view is folded into its front's card on the boards; here only the
     fronts are offered, and only images whose file is stored. */
  const stored: ProposalImage[] = [];
  for (const b of boards?.moodboards ?? []) {
    for (const i of b.images) {
      if (i.available && i.url !== null && i.backOfImageId === null) stored.push({ id: i.id, url: i.url, board: b.name, note: i.note });
    }
  }
  const images: ProposalData['images'] = boards === null ? UNREAD
    : stored.length === 0 ? { state: 'none', why: 'No images on this production’s mood boards yet.' }
      : ok(stored);

  const colours = palette?.palette?.colours ?? [];
  const paletteWords: ProposalData['palette'] = palette === null ? UNREAD
    : colours.length === 0 ? { state: 'none', why: 'No palette is set for this production.' }
      : ok(colours.map((c) => ({ word: c.word, hex: c.hex })));

  const figures: ProposalData['figures'] = figuresRead === null || !Array.isArray(figuresRead.characters) ? UNREAD : ok({
    characters: Object.fromEntries(figuresRead.characters.map((c) => [c.characterId, { looks: c.looks, garments: c.garments, cost: c.cost, firstLook: c.firstLook ?? null }])),
    unmatchedCost: figuresRead.unmatchedCost,
    scenes: Object.fromEntries(figuresRead.scenes.map((s) => [s.key, { looks: s.looks, garments: s.garments }])),
    looks: figuresRead.looks,
    garments: figuresRead.garments,
    toReview: figuresRead.toReview,
  });

  return {
    project: { id: p.id, title: p.title, typeLabel: p.contentLabel, genre: p.genre, director: p.director, coverUrl: p.coverUrl },
    preparedBy: me === null ? null : me.displayName ?? me.email,
    studio: me?.orgName ?? null,
    house, cast, scenes, budget, tailors, images, palette: paletteWords, figures,
  };
}

function toScene(s: Scene, numbered: boolean): ProposalScene {
  const label = sceneLabel(s, numbered);
  return {
    key: breakdownKeyOf(s),
    label: label.text,
    ours: label.ours,
    // The heading as the frames show it; a corrected one says so (`headingLabel`).
    slug: headingLabel(s),
    /* The cues as printed, of the characters the parser found speaking. */
    speaking: s.characters.filter((c) => c.speaking).map((c) => c.cue),
  };
}

function toBudget(plan: PlanView): ProposalData['budget'] {
  const t = plan.totals;
  if (t.currency === null) return { state: 'none', why: 'The budget plan has no currency set yet, so it has no totals.' };
  const cur = t.currency;
  return ok({
    allocated: t.allocatedMinor === null ? null : money(t.allocatedMinor, cur),
    planned: money(t.total, cur),
    projected: t.projectedMinor === null ? null : money(t.projectedMinor, cur),
    invoiced: money(plan.invoiced.minor, cur),
    costumes: t.costumesTotal,
    byCategory: plan.categories.map((c) => ({ label: CATEGORY_LABEL[c], amount: money(t.byCategory[c], cur) })),
  });
}
