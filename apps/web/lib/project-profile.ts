/**
 * ONE PRODUCTION'S STORED FACTS, read for its profile and its setup page
 * (preview36 layers 23, 27 and 28).
 *
 * Every read here is the API's; nothing is kept in the browser. What a
 * production has no column for yet is `lib/project-preview.ts`, read on the
 * client. Each read fails on its own: a list that could not be read is null,
 * never an empty list, so a screen can say "could not be read" instead of
 * "none".
 *
 * Server-only (it reads the session cookie through `lib/proxy.ts`).
 */
import type { Scene, Session } from './api';
import { sceneLabel, scriptLines } from './character-script';
import { printsSceneNumbers } from './scene-frame';
import { apiFetch } from './proxy';
import { breakdownKeyOf } from './scene-keys';
import { headingLabel } from './heading-correction';

export interface ProjectSummary {
  id: string;
  title: string;
  status: string | null;
  director: string | null;
  contentType: string | null;
  contentLabel: string | null;
  houseId: string | null;
  houseName: string | null;
  genre: string[];
  coverUrl: string | null;
  /** The most scenes any of its scripts has, as the parser counted. Null when no script. */
  scenes: number | null;
  /** Its characters, as its roster lists them (the overview counts them); null when not read. */
  characters: number | null;
  scripts: number;
}

/** `projects.status` as the screens name it — lib/project-status.ts, where a browser component can read it too. */
export { PROJECT_STATUS_LABEL } from './project-status';

/** What a card says of its scenes: the parser's count, or why there is none. */
export function scenesLine(p: Pick<ProjectSummary, 'scenes' | 'scripts'>): string {
  if (p.scripts === 0) return 'No script yet';
  if (p.scenes === null) return 'No scenes read from its script yet';
  return p.scripts === 1
    ? `${p.scenes} scene${p.scenes === 1 ? '' : 's'}, as the parser read them`
    : `${p.scripts} scripts · up to ${p.scenes} scenes, as the parser read them`;
}

interface ListRow { id: string; title: string; productionHouseId?: string | null; contentType?: string | null; genre?: string[] | null; director?: string | null }
interface OverviewRow { id: string; title: string; status?: string | null; director?: string | null; contentLabel?: string | null; houseName?: string | null; scenes?: number | null; characters?: number; scripts?: number; coverUrl?: string | null }

export type Loaded<T> = { ok: true; value: T } | { ok: false; status: number };

async function read<T>(session: Session, path: string): Promise<Loaded<T>> {
  try {
    const r = await apiFetch<T>(session, path);
    return r.ok ? { ok: true, value: r.body } : { ok: false, status: r.status };
  } catch {
    return { ok: false, status: 503 };
  }
}

function summarise(row: ListRow, more: OverviewRow | undefined): ProjectSummary {
  return {
    id: row.id,
    title: row.title,
    status: more?.status ?? null,
    director: row.director ?? more?.director ?? null,
    contentType: row.contentType ?? null,
    contentLabel: more?.contentLabel ?? null,
    houseId: row.productionHouseId ?? null,
    houseName: more?.houseName ?? null,
    genre: row.genre ?? [],
    coverUrl: more?.coverUrl ?? null,
    scenes: more?.scenes ?? null,
    characters: typeof more?.characters === 'number' ? more.characters : null,
    scripts: more?.scripts ?? 0,
  };
}

/**
 * Every production in this organisation, in the list's order (oldest first),
 * joined with the overview's columns.
 *
 * The list is paged (200 a page, `apps/api/src/routes/projects.ts`); every
 * page is read, and one that fails is a failed read, not a shorter list. The
 * overview is needed too: without it a production's type and house would
 * read as "not set" when they were only not read.
 */
export async function loadProjects(session: Session): Promise<Loaded<ProjectSummary[]>> {
  const overview = read<{ projects?: OverviewRow[] }>(session, '/v1/projects/overview');
  const rows = await loadProjectRows<ListRow>(session);
  if (!rows.ok) return rows;
  const more = await overview;
  if (!more.ok) return more;
  const byId = new Map((more.value.projects ?? []).map((p) => [p.id, p]));
  return { ok: true, value: rows.value.map((row) => summarise(row, byId.get(row.id))) };
}

/**
 * EVERY ROW OF `GET /v1/projects`, all pages, in the list's order.
 *
 * The list answers 50 a page by default and 200 at most, so a single read
 * silently drops the 201st production from whatever reads it. This follows
 * `nextCursor` to the end; a page that fails is a failed read, never a shorter
 * list. `T` is the row shape the caller reads — the API's row, not a summary.
 */
export async function loadProjectRows<T extends { id: string }>(session: Session): Promise<Loaded<T[]>> {
  const rows: T[] = [];
  let cursor: string | null = null;
  let complete = false;
  for (let guard = 0; guard < 50 && !complete; guard += 1) {
    const path: string = `/v1/projects?limit=200${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
    const r: Loaded<{ projects?: T[]; nextCursor?: string | null }> = await read(session, path);
    if (!r.ok) return r;
    rows.push(...(r.value.projects ?? []));
    cursor = r.value.nextCursor ?? null;
    complete = cursor === null;
  }
  // Fifty pages of two hundred is past any organisation; stopping is a failed read, said as one.
  if (!complete) return { ok: false, status: 507 };
  return { ok: true, value: rows };
}

/** Every production's id and title, all pages — for switchers, pickers and title lookups. */
export async function loadProjectTitles(session: Session): Promise<Loaded<{ id: string; title: string }[]>> {
  const rows = await loadProjectRows<{ id: string; title: string }>(session);
  return rows.ok ? { ok: true, value: rows.value.map((p) => ({ id: p.id, title: p.title })) } : rows;
}

/** The production by id. 404 when it is not in this organisation. */
export async function loadProject(session: Session, id: string): Promise<Loaded<ProjectSummary>> {
  const all = await loadProjects(session);
  if (!all.ok) return all;
  const p = all.value.find((x) => x.id === id);
  return p === undefined ? { ok: false, status: 404 } : { ok: true, value: p };
}

export interface ProjectScript {
  id: string;
  filename: string;
  status: string;
  pageCount: number | null;
  sceneCount: number | null;
  uploadedAt: string;
}

/** Newest first, as the API orders them. */
export async function loadScripts(session: Session, projectId: string): Promise<Loaded<ProjectScript[]>> {
  const r = await read<{ scripts?: ProjectScript[] }>(session, `/v1/projects/${projectId}/scripts`);
  return r.ok ? { ok: true, value: r.value.scripts ?? [] } : r;
}

/**
 * Every scene of one script, in the breakdown's order, following the cursor to
 * the end. A page that fails partway is a failed read, not a shorter script.
 */
export async function loadScenes(session: Session, projectId: string, scriptId: string): Promise<Loaded<Scene[]>> {
  const all: Scene[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 50; guard += 1) {
    // 200 is the route's MAX_LIMIT (apps/api/src/routes/scripts.ts).
    const path: string = `/v1/scripts/${scriptId}/scenes?projectId=${projectId}&limit=200${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
    const r: Loaded<{ scenes?: Scene[]; nextCursor?: string | null }> = await read(session, path);
    if (!r.ok) return r;
    all.push(...(r.value.scenes ?? []));
    cursor = r.value.nextCursor ?? null;
    if (cursor === null) return { ok: true, value: all };
  }
  // Fifty pages of two hundred is far past any script; stopping is a failed read, said as one.
  return { ok: false, status: 507 };
}

export interface RosterCharacter {
  id: string;
  canonicalName: string;
  sceneCount: number;
  speakingSceneCount: number;
  costumeCount: number;
  hasMeasurements: boolean;
  /** A name only an earlier reading printed (apps/api/src/cast/in-script.ts): its scene counts are that reading's. */
  leftBehind: boolean;
}

export async function loadCharacters(session: Session, projectId: string): Promise<Loaded<RosterCharacter[]>> {
  const r = await read<{ characters?: RosterCharacter[] }>(session, `/v1/projects/${projectId}/characters`);
  return r.ok ? { ok: true, value: r.value.characters ?? [] } : r;
}

/** A look: one of a character's costumes, as `GET /v1/characters/:id/costumes` lists it. */
export interface LookSummary { id: string; name: string; variationLabel: string | null; status: string }

/** One character's looks in one production. An answer with no list is not an empty list. */
export async function loadLooks(session: Session, projectId: string, characterId: string): Promise<Loaded<LookSummary[]>> {
  const r = await read<{ costumes?: LookSummary[] }>(session, `/v1/characters/${encodeURIComponent(characterId)}/costumes?projectId=${encodeURIComponent(projectId)}`);
  if (!r.ok) return r;
  return Array.isArray(r.value.costumes) ? { ok: true, value: r.value.costumes } : { ok: false, status: 502 };
}

/**
 * How many saved pieces of research are tagged to this production (Update 5,
 * Prompt 13a: `research_tags`). A failed read is a failed read, never a 0.
 */
export async function loadResearchCount(session: Session, projectId: string): Promise<Loaded<number>> {
  const r = await read<{ articles?: unknown[] }>(session, `/v1/research/tagged?kind=project&ref=${encodeURIComponent(projectId)}`);
  if (!r.ok) return r;
  return Array.isArray(r.value.articles) ? { ok: true, value: r.value.articles.length } : { ok: false, status: 502 };
}

export interface CastActor {
  id: string;
  name: string;
  castAs: { characterId: string; characterName: string; projectId: string; projectTitle: string }[];
}

export async function loadActors(session: Session): Promise<Loaded<CastActor[]>> {
  const r = await read<{ performers?: CastActor[] }>(session, '/v1/performers');
  return r.ok ? { ok: true, value: r.value.performers ?? [] } : r;
}

export interface ActorContact { phone: string | null; email: string | null; agent: string | null }

export async function loadContact(session: Session, actorId: string): Promise<Loaded<ActorContact>> {
  const r = await read<{ contact?: ActorContact }>(session, `/v1/performers/${actorId}/contact`);
  return r.ok && r.value.contact !== undefined ? { ok: true, value: r.value.contact } : { ok: false, status: r.ok ? 500 : r.status };
}

/**
 * A house in the directory. `place` is null when it could not be read, which
 * is not the same as a house whose city nobody recorded (`city: null`).
 */
export interface HouseRow {
  id: string;
  name: string;
  retired: boolean;
  place: { city: string | null; foundedYear: number | null } | null;
}

interface HouseListRow { id: string; name: string; retired: boolean }
interface HousePlaceRow { id: string; city: string | null; foundedYear: number | null }

/**
 * The directory joined with each house's place. `/v1/production-houses`
 * carries no city or founding year; only its overview does.
 */
export async function loadHouses(session: Session): Promise<Loaded<HouseRow[]>> {
  const [list, overview] = await Promise.all([
    read<{ houses?: HouseListRow[] }>(session, '/v1/production-houses'),
    read<{ houses?: HousePlaceRow[] }>(session, '/v1/production-houses/overview'),
  ]);
  if (!list.ok) return list;
  const places = overview.ok ? new Map((overview.value.houses ?? []).map((h) => [h.id, h])) : new Map<string, HousePlaceRow>();
  return {
    ok: true,
    value: (list.value.houses ?? []).map((h) => {
      const at = places.get(h.id);
      return { id: h.id, name: h.name, retired: h.retired, place: at === undefined ? null : { city: at.city, foundedYear: at.foundedYear } };
    }),
  };
}

/** "Mumbai · est. 2008", what of it was recorded, or why there is nothing to show. */
export function housePlaceLine(house: HouseRow): string {
  if (house.place === null) return 'Its city could not be read';
  const parts = [house.place.city, house.place.foundedYear === null ? null : `est. ${house.place.foundedYear}`]
    .filter((x): x is string => x !== null && x !== '');
  return parts.length === 0 ? 'City and founding year not recorded' : parts.join(' · ');
}

export interface ContentTypeRow { key: string; label: string }

export async function loadContentTypes(session: Session): Promise<Loaded<ContentTypeRow[]>> {
  const r = await read<{ contentTypes?: ContentTypeRow[] }>(session, '/v1/content-types');
  return r.ok ? { ok: true, value: r.value.contentTypes ?? [] } : r;
}

/**
 * What a browser-kept song or brand deal needs to name its scene and its
 * character: breakdown key → the scene's label (the script's number, or `#N`
 * marked as ours) and character id → name. Empty maps when there is no script
 * or the read failed — a reference that does not resolve then says its scene
 * is no longer in the script, which is the honest reading of either.
 */
export async function loadReferenceNames(session: Session, projectId: string): Promise<{
  sceneLabels: Record<string, string>;
  characterNames: Record<string, string>;
  scenes: { key: string; label: string; lines: { cue: string; text: string }[] }[];
  characters: { id: string; name: string }[];
}> {
  const [scripts, characters] = await Promise.all([loadScripts(session, projectId), loadCharacters(session, projectId)]);
  const script = scripts.ok ? currentScript(scripts.value) : undefined;
  const scenes = script === undefined ? null : await loadScenes(session, projectId, script.id);
  const sceneRows = scenes?.ok === true ? scenes.value.map((s, _at, all) => {
    const label = sceneLabel(s, printsSceneNumbers(all));
    return {
      key: breakdownKeyOf(s),
      label: `${label.text} · ${headingLabel(s)}`,
      /* The scene's own spoken lines, each with the speaker the parser's rule
         gives it, for picking the line that carries a brand. */
      lines: scriptLines(s)
        .filter((l) => l.element.type === 'dialogue')
        .map((l) => ({ cue: l.speaker ?? '', text: l.element.text })),
    };
  }) : [];
  const cast = characters.ok ? characters.value.map((c) => ({ id: c.id, name: c.canonicalName })) : [];
  return {
    sceneLabels: Object.fromEntries(sceneRows.map((s) => [s.key, s.label])),
    characterNames: Object.fromEntries(cast.map((c) => [c.id, c.name])),
    scenes: sceneRows,
    characters: cast,
  };
}

/**
 * The newest script the parser has finished (`ready`, or `analyzing`, whose
 * scenes already exist — 0000_initial's `scripts_status_valid`), or undefined
 * when none has. Never an unparsed one: its zero scenes would read as a script
 * with no scenes.
 */
export function currentScript(scripts: ProjectScript[]): ProjectScript | undefined {
  return scripts.find((s) => s.status === 'ready' || s.status === 'analyzing');
}
