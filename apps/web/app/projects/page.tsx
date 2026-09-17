/**
 * PRODUCTIONS. `GET /v1/projects` has existed since the beginning and no UI
 * ever called it, so the product looked single-production while the API was not.
 *
 * READ-ONLY, and it says so. The session pins ONE project id — creating or
 * switching needs a session model that does not exist yet, and a switcher that
 * silently did nothing would be worse than a list that admits the limit.
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { RenameProduction } from '../../components/RenameProduction';
import { Sidebar } from '../../components/Sidebar';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface ProjectRow {
  id: string;
  title: string;
  productionHouse?: string | null;
  createdAt?: string;
}

export default async function Projects(): Promise<React.ReactElement> {
  const session = await readSession();
  let projects: ProjectRow[] = [];
  let unreachable = false;
  if (session !== null) {
    try {
      const result = await apiFetch<{ projects?: ProjectRow[] }>(session, '/v1/projects');
      // A 500 IS NOT AN EMPTY LIST. Without this the crumb below reads
      // "0 in this organisation" — a statement of fact from a failed read.
      // See lib/proxy.ts `unreadable`.
      projects = result.ok ? result.body.projects ?? [] : [];
      unreachable = unreadable(result);
    } catch {
      unreachable = true;
    }
  }

  return (
    <div className="shell">
      <Sidebar active="projects" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">Produc<em>tions</em></h1>
          <div className="page-head__crumb">
            {session === null ? 'NOT SIGNED IN'
              : unreachable ? 'COULD NOT BE READ'
                : `${projects.length} in this organisation`}
          </div>
        </header>

        {session === null ? <DevSignIn /> : null}

        {unreachable ? (
          <section className="panel panel--empty" data-testid="api-unreachable">
            <div className="panel__eyebrow">API UNREACHABLE</div>
            <h2 className="panel__headline">Productions could not be loaded</h2>
            <p>Nothing here is cached or invented. Start the API and reload.</p>
          </section>
        ) : null}

        {session !== null && !unreachable ? (
          <section className="panel" data-testid="projects-page">
            <div className="panel__eyebrow">PRODUCTIONS</div>
            <h2 className="panel__headline">Every production in this organisation</h2>
            <p className="panel__detail panel__detail--warn" data-testid="projects-read-only">
              <b>One production, and you can rename it.</b> The session pins a single
              production, so the rest of the product always shows the one marked CURRENT
              below. Creating and switching need a session model that does not exist yet —
              a switcher that silently did nothing would be worse than saying so.
            </p>
            <p className="panel__detail" data-testid="projects-rename-why">
              The title is the heading on the printed master breakdown and on every
              per-character plot, so it is worth setting before anything is printed.
            </p>
            <table className="summary__places" data-testid="projects-table">
              <thead><tr><th>Title</th><th>Production house</th><th></th></tr></thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id} data-testid="project-row">
                    <td>{project.title}</td>
                    <td>
                      {project.productionHouse ?? (
                        <span className="summary__unset">not set</span>
                      )}
                    </td>
                    <td>
                      {project.id === session.projectId ? (
                        <>
                          <span className="history__ref" data-testid="project-current">CURRENT</span>
                          {' '}
                          <RenameProduction projectId={project.id} title={project.title} />
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
      </main>
    </div>
  );
}
