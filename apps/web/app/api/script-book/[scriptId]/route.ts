/**
 * ONE SCRIPT, WHOLE, FOR THE SCRIPTS TAB'S VIEWER (Update 5, Prompt 13c).
 *
 * `GET /api/script-book/<script id>?projectId=<its production>` → every scene
 * of that script, following the scenes route's cursor to the end
 * (`loadScenes`): a book missing its later scenes would be a book whose last
 * pages are silently absent. A page that fails partway is a failed read, said
 * as one, never a shorter script. The API checks the script is in that
 * production (404 otherwise), so the viewer can open any production's script,
 * not only the one the session is on.
 */
import { NextResponse } from 'next/server';

import { loadScenes } from '../../../../lib/project-profile';
import { readSession } from '../../../../lib/proxy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, context: { params: Promise<{ scriptId: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { scriptId } = await context.params;
  const projectId = new URL(request.url).searchParams.get('projectId') ?? '';
  if (!UUID.test(scriptId) || !UUID.test(projectId)) return NextResponse.json({ error: 'a script id and its production id are needed' }, { status: 400 });
  const read = await loadScenes(session, projectId, scriptId);
  if (!read.ok) return NextResponse.json({ error: read.status === 404 ? 'That script is not in this production.' : 'The script could not be read.' }, { status: read.status });
  return NextResponse.json({ scenes: read.value });
}
