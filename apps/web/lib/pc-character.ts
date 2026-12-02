/**
 * EVERYTHING THE TEACHER'S CHARACTER PROFILE READS, ONCE, ON THE SERVER.
 *
 * His profile spans eight tabs, and the header, the ID card and the
 * "Connected" rail read across all of them, so each tab's page loads the lot:
 * the character's card (which production it is in), its parsed facts and
 * measurements, the team's profile and linked actors, identity and costume
 * questions, gallery, looks, colours, references, its co-stars, the budget
 * plan's money for it, and the production's own brief (for the ID card).
 *
 * THE PRODUCTION YOU ARE IN. Every character route answers for the session's
 * production, so a character of another production — which his list shows —
 * is `elsewhere`: the page names the production and offers to work in it,
 * rather than reading half of it and saving nothing.
 *
 * A read that fails is `null` and its tab says so; it is never shown as an
 * empty tab, which would say "nothing here".
 */
import type { CharacterDetail, Session } from './api';
import type { Actor, Profile } from './character-types';
import { apiFetch, readSession } from './proxy';
import type { PcCharacter, PcPlan } from '../components/pc/CharacterCard';

export interface PcIdentity { [k: string]: string | null }
export interface PcPhoto { id: string; caption: string | null; url: string | null; position: number }
export interface PcLook { id: string; galleryId: string | null; photoUrl: string | null; [k: string]: string | number | null }
export interface PcMarker { id: string; x: number; y: number; note: string; sceneLabel: string | null; location: string | null; costMinor: number | null }
export interface PcReference {
  id: string; boardId: string; boardName: string; url: string | null; caption: string | null; priceMinor: number | null; tags: string[];
  sceneLabel: string | null; changeNote: string | null; editedUrl: string | null; markers: PcMarker[];
}
export interface PcProduction {
  id: string; title: string; contentType: string | null; contentLabel: string | null; houseName: string | null;
  contactPhone: string | null; contactEmail: string | null; shootStart: string | null;
}

export type PcCharacterPage =
  | { state: 'no-session' }
  | { state: 'not-found' }
  | { state: 'unreachable' }
  | { state: 'elsewhere'; card: PcCharacter & { archived: boolean }; currentProjectId: string }
  | {
    state: 'ready'; session: Session; card: PcCharacter & { archived: boolean }; measureTotal: number;
    detail: CharacterDetail; profile: Profile | null; actors: Actor[];
    identity: PcIdentity | null; gallery: PcPhoto[] | null; looks: PcLook[] | null;
    colours: { suit: string[]; avoid: string[] } | null; references: PcReference[] | null;
    coStars: PcCharacter[] | null; plan: PcPlan | null; maxPlanned: number; production: PcProduction;
  };

export async function loadPcCharacter(id: string): Promise<PcCharacterPage> {
  const session = await readSession();
  if (session === null) return { state: 'no-session' };
  try {
    const one = await apiFetch<{ character: PcCharacter & { archived: boolean }; measureTotal: number }>(session, `/v1/studio/characters/${encodeURIComponent(id)}`);
    if (one.status === 404 || one.status === 400) return { state: 'not-found' };
    if (!one.ok) return { state: 'unreachable' };
    const card = one.body.character;
    if (card.projectId !== session.projectId) return { state: 'elsewhere', card, currentProjectId: session.projectId };
    const c = encodeURIComponent(id);
    const p = card.projectId;
    const soft = <T,>(path: string): Promise<T | null> => apiFetch<T>(session, path).then((r) => (r.ok ? r.body : null)).catch(() => null);
    const [detail, prof, identity, gallery, looks, colours, refs, cast, ws, details, overview] = await Promise.all([
      apiFetch<CharacterDetail>(session, `/v1/characters/${c}?projectId=${p}`),
      apiFetch<{ profile: Profile | null; actors: Actor[] }>(session, `/v1/characters/${c}/profile`),
      soft<PcIdentity>(`/v1/characters/${c}/identity`),
      soft<{ photos: PcPhoto[] }>(`/v1/characters/${c}/gallery`),
      soft<{ looks: PcLook[] }>(`/v1/characters/${c}/looks`),
      soft<{ suit: string[]; avoid: string[] }>(`/v1/characters/${c}/colours`),
      soft<{ references: PcReference[] }>(`/v1/characters/${c}/references`),
      soft<{ characters: PcCharacter[] }>(`/v1/studio/characters?projectId=${p}`),
      soft<{ characters: { name: string; standing: string }[]; costumes: { character: string; price: { source: string; totalMinor: number } }[] }>(`/v1/projects/${p}/budget-workspace`),
      soft<Record<string, unknown>>(`/v1/projects/${p}/records/details`),
      soft<{ projects?: { id: string; title: string; contentType: string | null; contentLabel: string | null; houseName: string | null }[] }>('/v1/projects/overview'),
    ]);
    if (detail.status === 404) return { state: 'not-found' };
    if (!detail.ok || !prof.ok) return { state: 'unreachable' };
    /* The plan's money for every character of the production, to draw his budget bar against the largest. */
    const plans = new Map<string, PcPlan>();
    if (ws !== null) {
      for (const ch of ws.characters) {
        const mine = ws.costumes.filter((x) => x.character === ch.name);
        plans.set(ch.name.toUpperCase(), {
          standing: ch.standing, costumes: mine.length, unpriced: mine.filter((x) => x.price.source === 'unpriced').length,
          plannedMinor: mine.filter((x) => x.price.source !== 'unpriced').reduce((a, x) => a + x.price.totalMinor, 0),
        });
      }
    }
    const planOf = (x: Pick<PcCharacter, 'name' | 'normalized'>): PcPlan | null =>
      ws === null ? null : plans.get(x.normalized.toUpperCase()) ?? plans.get(x.name.toUpperCase()) ?? { standing: '', costumes: 0, unpriced: 0, plannedMinor: 0 };
    const row = overview?.projects?.find((x) => x.id === p);
    const s = (k: string): string | null => (typeof details?.[k] === 'string' && details[k] !== '' ? details[k] as string : null);
    return {
      state: 'ready', session, card, measureTotal: one.body.measureTotal, detail: detail.body, profile: prof.body.profile, actors: prof.body.actors,
      identity, gallery: gallery?.photos ?? null, looks: looks?.looks ?? null, colours, references: refs?.references ?? null,
      coStars: cast === null ? null : cast.characters.filter((x) => x.id !== card.id),
      plan: planOf(card), maxPlanned: Math.max(0, ...[...plans.values()].map((x) => x.plannedMinor)),
      production: {
        id: p, title: card.projectTitle, contentType: row?.contentType ?? null, contentLabel: row?.contentLabel ?? card.contentLabel ?? null,
        houseName: row?.houseName ?? null, contactPhone: s('contactPhone'), contactEmail: s('contactEmail'), shootStart: s('shootStart'),
      },
    };
  } catch {
    return { state: 'unreachable' };
  }
}
