/**
 * A production's scenes and characters, for tagging something to them from a
 * page about another production (a paper bill, Update 4 Phase 5): each scene
 * by its breakdown key with its label (the script's number, or `#N` marked as
 * ours), each character by id with its name. The current script's scenes;
 * none when no script has been read yet, and the reply says which.
 *
 * GET only. A production outside this organisation is a 404, and a read that
 * failed is a 503 — never an empty list, which would read as "no scenes".
 */
import { NextResponse } from 'next/server';

import { sceneLabel } from '../../../../lib/character-script';
import { headingLabel } from '../../../../lib/heading-correction';
import { printsSceneNumbers } from '../../../../lib/scene-frame';
import { currentScript, loadCharacters, loadProject, loadScenes, loadScripts } from '../../../../lib/project-profile';
import { readSession } from '../../../../lib/proxy';
import { breakdownKeyOf } from '../../../../lib/scene-keys';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const project = await loadProject(session, id);
  if (!project.ok) {
    return project.status === 404
      ? NextResponse.json({ error: 'production not found' }, { status: 404 })
      : NextResponse.json({ error: 'could not be read' }, { status: 503 });
  }
  const [scripts, characters] = await Promise.all([loadScripts(session, id), loadCharacters(session, id)]);
  if (!scripts.ok || !characters.ok) return NextResponse.json({ error: 'could not be read' }, { status: 503 });
  const script = currentScript(scripts.value);
  const scenes = script === undefined ? null : await loadScenes(session, id, script.id);
  if (scenes !== null && !scenes.ok) return NextResponse.json({ error: 'could not be read' }, { status: 503 });
  return NextResponse.json({
    hasScript: script !== undefined,
    scenes: scenes === null ? [] : scenes.value.map((s, _at, all) => {
      const label = sceneLabel(s, printsSceneNumbers(all));
      // A corrected heading is offered as corrected (`headingLabel`), as every other scene picker offers it.
      return { key: breakdownKeyOf(s), label: `${label.text} · ${headingLabel(s)}` };
    }),
    characters: characters.value.map((c) => ({ id: c.id, name: c.canonicalName })),
  });
}
