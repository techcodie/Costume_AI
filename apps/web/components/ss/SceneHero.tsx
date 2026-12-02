/**
 * THE TEACHER'S SCENE STUDIO HEAD ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): "My Space · Scene Studio", his title, the
 * production, Upload script and Share — and his bar of figures under it.
 *
 * A proposal for Ritik's review: Scene Studio is his. This sits ABOVE the
 * studio and changes nothing inside it — the parser's scenes, numbers, pages
 * and speaking characters behave exactly as before.
 *
 * EVERY FIGURE IS COUNTED, NOT ESTIMATED, and says where it comes from:
 *   scenes, characters, costumes, changes and story days — the script's own
 *   breakdown (the export every printed breakdown reads); sizes — characters
 *   with any measurement; budget — the budget plan's projected total, marked
 *   when a costume is not priced yet. A figure whose read failed is "—",
 *   never 0. His "✦ Run AI analysis" is not drawn: the breakdown is the
 *   parser's, deterministic, and a button calling it AI would say otherwise.
 */
import Link from 'next/link';

import type { BreakdownExport } from '../../lib/breakdown-export';
import { lakh, typeLabel } from '../../lib/pc';
import { apiFetch, readSession } from '../../lib/proxy';
import { SceneComposer } from './SceneComposer';
import { SceneHeroControls } from './SceneHeroControls';
import { ScriptCrumb } from '../ScriptCrumb';

export async function SceneHero({ scriptId, filename }: { scriptId: string | null; filename: string | null }): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  const p = session.projectId;
  const soft = <T,>(path: string): Promise<T | null> => apiFetch<T>(session, path).then((r) => (r.ok ? r.body : null)).catch(() => null);
  const [overview, exp, chars, ws] = await Promise.all([
    soft<{ projects?: { id: string; title: string; contentType: string | null; contentLabel: string | null; houseName: string | null }[] }>('/v1/projects/overview'),
    scriptId === null ? Promise.resolve(null) : soft<BreakdownExport>(`/v1/scripts/${scriptId}/breakdown-export?projectId=${p}`),
    soft<{ characters?: { measured: number }[] }>(`/v1/studio/characters?projectId=${p}`),
    soft<{ computed?: { totals?: { totalMinor: number; costumesUnpriced: number } } }>(`/v1/projects/${p}/budget-workspace`),
  ]);
  const projects = (overview?.projects ?? []).map((x) => ({ id: x.id, label: `${x.title}${x.contentLabel === null ? '' : ` · ${x.contentLabel.toLowerCase()}`}` }));
  const scenes = exp?.scenes.filter((s) => !s.omitted) ?? null;
  const costumes = scenes === null ? null : [...new Map(scenes.flatMap((s) => s.costumes).map((c) => [c.key, c])).values()];
  const cast = scenes === null ? null : new Set(scenes.flatMap((s) => s.cast.map((c) => c.name)));
  const totals = ws?.computed?.totals ?? null;
  const here = overview?.projects?.find((x) => x.id === p) ?? null;
  /* The script's characters, most scenes first — the names his "Characters" chip lists. */
  const names = scenes === null ? [] : [...scenes.flatMap((s) => s.cast.map((c) => c.name)).reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
  const chips = [
    ...(here === null ? [] : [{ label: 'Project', value: here.title }]),
    ...(here?.houseName == null ? [] : [{ label: 'House', value: here.houseName }]),
    ...(here === null ? [] : [{ label: '', value: typeLabel(here.contentType, here.contentLabel) ?? 'Type not chosen' }]),
  ];
  const tiles: { value: string; label: string; href: string; testid: string; title?: string }[] = [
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
  return (
    <div className="ss-hero" data-testid="ss-hero">
      <div className="ss-wrap" style={{ paddingBottom: 0 }}>
        <div className="ss-top">
          <div>
            <div className="ss-lab">My Space · Scene Studio</div>
            <h1>Scene Studio <em>script breakdown</em></h1>
            <div className="ss-mono" style={{ fontSize: 12, color: 'var(--ss-mut)', marginTop: 6 }}>Upload a script. Every scene, character and costume change is counted from it.</div>
            {/* The script on screen, following an upload or a draft switch without a reload — the header this head replaces said it. */}
            <div className="ss-mono" style={{ fontSize: 12, marginTop: 4 }}>Script: <ScriptCrumb initial={filename} none="no script loaded" /></div>
          </div>
          <SceneHeroControls projects={projects} current={p} />
        </div>
        <SceneComposer names={names} chips={chips} hasScript={scriptId !== null} />
        <div className="ss-ab" data-testid="ss-stats">
          {tiles.map((t) => (
            <Link key={t.label} href={t.href} className="ss-a" title={t.title} data-testid={t.testid}><b>{t.value}</b><span>{t.label}</span></Link>
          ))}
        </div>
      </div>
    </div>
  );
}
