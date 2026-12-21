/**
 * SCENE STUDIO'S BAR OF FIGURES, AND THE NAMES ITS COMPOSER OFFERS — read in ONE place.
 *
 * The head (components/ss/SceneHero.tsx) is drawn on the server, for the script the server loaded. An upload or a
 * draft switch happens in the browser afterwards, and the bar went on saying "—" under a contact sheet of 56 scenes:
 * two statements about the script on screen, one of them stale. So the head reads these figures here when the page is
 * drawn, and again through /api/scene-hero whenever the studio announces another script (SceneHeroLive.tsx).
 *
 * EVERY FIGURE IS COUNTED, NOT ESTIMATED: scenes, costumes, changes and story days from the script's own breakdown
 * (the export every printed breakdown reads); budget, the budget plan's projected total, marked when a costume is
 * not priced yet. A figure whose read failed is "—", never 0.
 *
 * CHARACTERS AND SIZES ARE ONE POPULATION: the production's characters that THIS script names as it reads now,
 * by identity (`inScripts`, apps/api/src/cast/in-script.ts) — everybody with a cue in it, heard-only voices
 * included, as the costume flow and the Characters view count them. Sizes is how many of those have a measurement
 * recorded, out of the same number. It used to be measured-of-every-row, and the characters figure counted only the
 * people on camera: so a heard-only voice, and every name an earlier reading had put in the cast and this reading
 * no longer prints, made the sizes figure count out of more people than the characters figure beside it. Those
 * names are kept and shown, marked, on Sizes & Measurements; they are not this script's characters. The composer's
 * names are the same people.
 */
import type { Character, Session } from './api';
import type { BreakdownExport } from './breakdown-export';
import { lakh } from './pc';
import { apiFetch } from './proxy';

export interface HeroTile { value: string; label: string; href: string; testid: string; title?: string }
export interface HeroFigures { scriptId: string | null; tiles: HeroTile[]; names: string[] }

export async function heroFigures(session: Session, scriptId: string | null): Promise<HeroFigures> {
  const p = session.projectId;
  const soft = <T,>(path: string): Promise<T | null> => apiFetch<T>(session, path).then((r) => (r.ok ? r.body : null)).catch(() => null);
  const [exp, chars, ws] = await Promise.all([
    scriptId === null ? Promise.resolve(null) : soft<BreakdownExport>(`/v1/scripts/${scriptId}/breakdown-export?projectId=${p}`),
    soft<{ characters?: Pick<Character, 'canonicalName' | 'hasMeasurements' | 'inScripts'>[] }>(`/v1/projects/${p}/characters`),
    soft<{ computed?: { totals?: { totalMinor: number; costumesUnpriced: number } } }>(`/v1/projects/${p}/budget-workspace`),
  ]);
  const scenes = exp?.scenes.filter((s) => !s.omitted) ?? null;
  const costumes = scenes === null ? null : [...new Map(scenes.flatMap((s) => s.costumes).map((c) => [c.key, c])).values()];
  /* This script's characters, by identity, with their scenes in it. Null when there is no script or no roster. */
  const cast = scriptId === null || chars?.characters === undefined ? null : chars.characters.flatMap((c) => {
    const here = c.inScripts.find((s) => s.scriptId === scriptId);
    return here === undefined ? [] : [{ name: c.canonicalName, measured: c.hasMeasurements, scenes: here.scenes }];
  });
  const sized = cast === null ? null : cast.filter((c) => c.measured).length;
  const totals = ws?.computed?.totals ?? null;
  /* The same people, most scenes first — the names his "Characters" chip lists. */
  const names = cast === null ? [] : [...cast].sort((a, b) => b.scenes - a.scenes || a.name.localeCompare(b.name)).map((c) => c.name);
  const tiles: HeroTile[] = [
    { value: scenes === null ? '—' : String(scenes.length), label: 'scenes', href: '/scene', testid: 'ss-stat-scenes' },
    {
      value: cast === null ? '—' : String(cast.length), label: 'characters', href: '/scene/character', testid: 'ss-stat-characters',
      ...(cast === null ? {} : { title: `${cast.length} ${cast.length === 1 ? 'character has' : 'characters have'} a cue in this script as it reads now, heard-only voices included` }),
    },
    { value: costumes === null ? '—' : String(costumes.length), label: 'costumes', href: '/costume', testid: 'ss-stat-costumes' },
    { value: costumes === null ? '—' : String(costumes.filter((c) => c.ordinal > 1).length), label: 'changes', href: '/scene/flow', testid: 'ss-stat-changes' },
    { value: exp?.storyDayCount === null || exp?.storyDayCount === undefined ? '—' : String(exp.storyDayCount), label: 'story days', href: '/scene/flow', testid: 'ss-stat-days' },
    {
      value: cast === null || sized === null ? '—' : `${sized}/${cast.length}`, label: 'sizes', href: '/measurements', testid: 'ss-stat-sizes',
      ...(cast === null || sized === null ? {} : { title: `${sized} of this script's ${cast.length} characters have a measurement recorded` }),
    },
    {
      /* Nothing planned is "—": "₹0 budget" would read as a production with no money. */
      value: totals === null || totals.totalMinor === 0 ? '—' : `${totals.costumesUnpriced > 0 ? '≥' : ''}${lakh(totals.totalMinor / 100)}`, label: 'budget', href: `/budget?project=${p}`, testid: 'ss-stat-budget',
      ...(totals !== null && totals.costumesUnpriced > 0 ? { title: `${totals.costumesUnpriced} costume${totals.costumesUnpriced === 1 ? ' is' : 's are'} not priced yet, so the total can only grow` } : {}),
    },
  ];
  return { scriptId, tiles, names };
}
