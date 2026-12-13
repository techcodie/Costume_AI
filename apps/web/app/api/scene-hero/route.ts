import { NextResponse } from 'next/server';

import { readSession } from '../../../lib/proxy';
import { heroFigures } from '../../../lib/scene-hero';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Scene Studio's figures for `?script=<id>` (or no script: `?script=`), read as the page reads them when it is drawn
 * (lib/scene-hero.ts). The head asks again here when the studio announces another script after an upload.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const asked = new URL(request.url).searchParams.get('script') ?? '';
  if (asked !== '' && !UUID.test(asked)) return NextResponse.json({ error: 'script must be a script id' }, { status: 400 });
  return NextResponse.json(await heroFigures(session, asked === '' ? null : asked));
}
