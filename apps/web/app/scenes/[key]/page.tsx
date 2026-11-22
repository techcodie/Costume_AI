/**
 * A SCENE, BY ITS KEY — the way every other page links into Scene Studio
 * (Update 5, Prompt 15a; D53).
 *
 * Scene Studio is Ritik's and is not changed. It selects a scene by the row id
 * in `?scene=`, and a parsed scene's row id is replaced by every re-parse, so a
 * link that carried one would go stale silently (CLAUDE.md: never store a
 * reference to a row that can be regenerated). Links carry the scene KEY
 * instead — `p:<fingerprint>`, `m:…`, `a:…` — and this page resolves it against
 * the script's scenes as they are now, then opens Scene Studio there.
 *
 * Which script: `?script=` when it is one of this production's scripts,
 * otherwise the newest — the same rule Scene Studio itself follows.
 *
 * A parsed key that no longer names a scene says so, with the way into the
 * script; it never opens Scene Studio on some other scene. A merged or added
 * scene (`m:` / `a:`) lives in the breakdown's edits, which Scene Studio
 * applies itself, so it opens on the script.
 */
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { isSceneKey, isUuid } from '../../../lib/entities';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import { breakdownKeyOf } from '../../../lib/scene-keys';
import { loadAllScenes } from '../../../lib/scenes';
import type { Scene } from '../../../lib/api';

export const dynamic = 'force-dynamic';

type Resolved =
  | { state: 'no-session' }
  | { state: 'unreadable' }
  | { state: 'bad-key' }
  | { state: 'no-script' }
  | { state: 'open'; href: string }
  | { state: 'gone'; scriptId: string; filename: string | null };

async function resolve(key: string, requested: string | null): Promise<Resolved> {
  const session = await readSession();
  if (session === null) return { state: 'no-session' };
  if (!isSceneKey(key)) return { state: 'bad-key' };
  const listed = await apiFetch<{ scripts?: { id: string; filename: string | null }[] }>(
    session, `/v1/projects/${session.projectId}/scripts`,
  );
  if (!listed.ok) return unreadable(listed) ? { state: 'unreadable' } : { state: 'no-script' };
  const scripts = listed.body.scripts ?? [];
  // By identity: a requested script must be one of this production's.
  const chosen = (requested === null ? undefined : scripts.find((s) => s.id === requested)) ?? scripts[0];
  if (chosen === undefined) return { state: 'no-script' };
  const studio = `/scene?script=${encodeURIComponent(chosen.id)}`;
  if (!key.startsWith('p:')) return { state: 'open', href: studio };
  let scenes: Scene[];
  try {
    scenes = await loadAllScenes(session, chosen.id);
  } catch {
    return { state: 'unreadable' };
  }
  const found = scenes.find((s) => breakdownKeyOf(s) === key);
  return found === undefined
    ? { state: 'gone', scriptId: chosen.id, filename: chosen.filename }
    : { state: 'open', href: `${studio}&scene=${encodeURIComponent(found.id)}` };
}

export default async function SceneByKey({ params, searchParams }: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const { key: raw } = await params;
  const key = decodeURIComponent(raw);
  const query = await searchParams;
  const script = typeof query['script'] === 'string' && isUuid(query['script']) ? query['script'] : null;
  let resolved: Resolved;
  try {
    resolved = await resolve(key, script);
  } catch {
    resolved = { state: 'unreadable' };
  }
  // Outside the try: redirect() works by throwing, and a catch would swallow it.
  if (resolved.state === 'open') redirect(resolved.href);

  const title = <>Scene <em>Studio</em></>;
  return (
    <PageShell active="scene" title={title} crumb="A scene, by its key">
      {resolved.state === 'no-session' ? <NoSession /> : null}
      {resolved.state === 'unreadable' ? <ApiUnreachable what="a scene that could not be looked up is not a scene that is gone." /> : null}
      {resolved.state === 'bad-key' ? (
        <section className="panel panel--empty" data-testid="scene-key-invalid">
          <h2 className="panel__headline">This link does not name a scene</h2>
          <p>A scene link carries the scene&rsquo;s key (p:, m: or a:). <Link href="/scene">Open Scene Studio</Link></p>
        </section>
      ) : null}
      {resolved.state === 'no-script' ? (
        <section className="panel panel--empty" data-testid="scene-key-no-script">
          <h2 className="panel__headline">This production has no script yet</h2>
          <p><Link href="/scene">Upload one in Scene Studio</Link></p>
        </section>
      ) : null}
      {resolved.state === 'gone' ? (
        <section className="panel panel--empty" data-testid="scene-key-gone" data-key={key}>
          <h2 className="panel__headline">That scene is no longer in this script</h2>
          <p>
            The scene this link named is not in {resolved.filename ?? 'the script'} as it reads now — a re-parse
            or a merge may have changed it. <Link href={`/scene?script=${encodeURIComponent(resolved.scriptId)}`}>Open the script in Scene Studio</Link>
          </p>
        </section>
      ) : null}
    </PageShell>
  );
}
