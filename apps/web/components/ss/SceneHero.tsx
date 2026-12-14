/**
 * THE TEACHER'S SCENE STUDIO HEAD ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): "My Space · Scene Studio", his title, the
 * production, Upload script and Share — and his bar of figures under it.
 *
 * A proposal for Ritik's review: Scene Studio is his. This sits ABOVE the
 * studio and changes nothing inside it — the parser's scenes, numbers, pages
 * and speaking characters behave exactly as before.
 *
 * EVERY FIGURE IS COUNTED, NOT ESTIMATED (lib/scene-hero.ts says where each
 * comes from), and FOLLOWS THE SCRIPT ON SCREEN: an upload happens after this
 * head is drawn, so the figures and the composer's names are read again when
 * the studio announces another script (SceneHeroLive.tsx). His "✦ Run AI
 * analysis" is not drawn: the breakdown is the parser's, deterministic, and a
 * button calling it AI would say otherwise.
 */
import { typeLabel } from '../../lib/pc';
import { apiFetch, readSession } from '../../lib/proxy';
import { heroFigures } from '../../lib/scene-hero';
import { SceneHeroControls } from './SceneHeroControls';
import { SceneHeroLive } from './SceneHeroLive';
import { ScriptCrumb } from '../ScriptCrumb';

export async function SceneHero({ scriptId, filename }: { scriptId: string | null; filename: string | null }): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  const p = session.projectId;
  const [overview, figures] = await Promise.all([
    apiFetch<{ projects?: { id: string; title: string; contentType: string | null; contentLabel: string | null; houseName: string | null }[] }>(session, '/v1/projects/overview')
      .then((r) => (r.ok ? r.body : null)).catch(() => null),
    heroFigures(session, scriptId),
  ]);
  const projects = (overview?.projects ?? []).map((x) => ({ id: x.id, label: `${x.title}${x.contentLabel === null ? '' : ` · ${x.contentLabel.toLowerCase()}`}` }));
  const here = overview?.projects?.find((x) => x.id === p) ?? null;
  const chips = [
    ...(here === null ? [] : [{ label: 'Project', value: here.title }]),
    ...(here?.houseName == null ? [] : [{ label: 'House', value: here.houseName }]),
    ...(here === null ? [] : [{ label: '', value: typeLabel(here.contentType, here.contentLabel) ?? 'Type not chosen' }]),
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
        <SceneHeroLive initial={figures} filename={filename} chips={chips} />
      </div>
    </div>
  );
}
