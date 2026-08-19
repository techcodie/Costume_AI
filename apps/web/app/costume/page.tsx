/**
 * The costume workspace. Server component, same shape as Summary and History:
 * read the session, find the current draft, hand its id to the client half.
 *
 * It resolves the DRAFT here rather than receiving it from Scene Studio,
 * because the two pages do not share client state. A breakdown is
 * `parse + operations` computed on read; a shared cache would be a second
 * source of truth for a thing designed to have exactly one.
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { CostumeWorkspace } from '../../components/CostumeWorkspace';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface DraftRow { id: string; filename: string | null }

async function currentDraft(): Promise<{
  id: string | null; filename: string | null; unreachable: boolean;
}> {
  const session = await readSession();
  if (session === null) return { id: null, filename: null, unreachable: false };
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    if (!listed.ok) return { id: null, filename: null, unreachable: false };
    const newest = listed.body.scripts?.[0];
    return {
      id: newest?.id ?? null,
      filename: newest?.filename ?? null,
      unreachable: false,
    };
  } catch {
    // Unreachable is a STATE with a remedy, never a blank page.
    return { id: null, filename: null, unreachable: true };
  }
}

export default async function Costume(): Promise<React.ReactElement> {
  const session = await readSession();
  const { id, filename, unreachable } = await currentDraft();

  return (
    <div className="shell">
      <Sidebar active="costume" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Costume <em>Workspace</em>
          </h1>
          <div className="page-head__crumb">
            {filename ?? (session === null ? 'NOT SIGNED IN' : 'NO SCRIPT LOADED')}
          </div>
        </header>

        {session === null ? <DevSignIn /> : null}

        {unreachable ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">API UNREACHABLE</div>
            <h2 className="panel__headline">The wardrobe could not be loaded</h2>
            <p>Nothing here is cached or invented. Start the API and reload.</p>
          </section>
        ) : null}

        {session !== null && !unreachable ? <CostumeWorkspace scriptId={id} /> : null}
      </main>
    </div>
  );
}
