/**
 * SCENE STUDIO'S BAR OF FIGURES, AND THE NAMES ITS COMPOSER OFFERS — read in ONE place.
 *
 * The head (components/ss/SceneHero.tsx) is drawn on the server, for the script the server loaded. An upload or a
 * draft switch happens in the browser afterwards, and the bar went on saying "—" under a contact sheet of 56 scenes:
 * two statements about the script on screen, one of them stale. So the head reads these figures here when the page is
 * drawn, and again through /api/scene-hero whenever the studio announces another script (SceneHeroLive.tsx).
 *
 * EVERY FIGURE IS COUNTED, NOT ESTIMATED: scenes, characters, costumes, changes and story days from the script's own
 * breakdown (the export every printed breakdown reads); sizes, characters with any measurement; budget, the budget
 * plan's projected total, marked when a costume is not priced yet. A figure whose read failed is "—", never 0.
 */
import type { Session } from './api';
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
    soft<{ characters?: { measured: number }[] }>(`/v1/studio/characters?projectId=${p}`),
    soft<{ computed?: { totals?: { totalMinor: number; costumesUnpriced: number } } }>(`/v1/projects/${p}/budget-workspace`),
  ]);
  const scenes = exp?.scenes.filter((s) => !s.omitted) ?? null;
  const costumes = scenes === null ? null : [...new Map(scenes.flatMap((s) => s.costumes).map((c) => [c.key, c])).values()];
  const cast = scenes === null ? null : new Set(scenes.flatMap((s) => s.cast.map((c) => c.name)));
  const totals = ws?.computed?.totals ?? null;
  /* The script's characters, most scenes first — the names his "Characters" chip lists. */
  const names = scenes === null ? [] : [...scenes.flatMap((s) => s.cast.map((c) => c.name)).reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
  const tiles: HeroTile[] = [
    { value: scenes === null ? '—' : String(scenes.length), label: 'scenes', href: '/scene', testid: 'ss-stat-scenes' },
    { value: cast === null ? '—' : String(cast.size), label: 'characters', href: '/scene/character', testid: 'ss-stat-characters' },
    { value: costumes === null ? '—' : String(costumes.length), label: 'costumes', href: '/costume', testid: 'ss-stat-costumes' },
    { value: costumes === null ? '—' : String(costumes.filter((c) => c.ordinal > 1).length), label: 'changes', href: '/scene/flow', testid: 'ss-stat-changes' },
    { value: exp?.storyDayCount === null || exp?.storyDayCount === undefined ? '—' : String(exp.storyDayCount), label: 'story days', href: '/scene/flow', testid: 'ss-stat-days' },
    { value: chars?.characters === undefined ? '—' : `${chars.characters.filter((c) => c.measured > 0).length}/${chars.characters.length}`, label: 'sizes', href: '/measurements', testid: 'ss-stat-sizes' },
    {
      /* Nothing planned is "—": "₹0 budget" would read as a production with no money. */
      value: totals === null || totals.totalMinor === 0 ? '—' : `${totals.costumesUnpriced > 0 ? '≥' : ''}${lakh(totals.totalMinor / 100)}`, label: 'budget', href: `/budget?project=${p}`, testid: 'ss-stat-budget',
      ...(totals !== null && totals.costumesUnpriced > 0 ? { title: `${totals.costumesUnpriced} costume${totals.costumesUnpriced === 1 ? ' is' : 's are'} not priced yet, so the total can only grow` } : {}),
    },
  ];
  return { scriptId, tiles, names };
}
