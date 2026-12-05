/**
 * THE TEACHER'S NOTEPAD, as he drew it on 4 December 2026
 * (components/notes/NotepadStudio.tsx): a person's own notes, kept as typed,
 * tagged from the studio, shown as bullets, a checklist or a document, filed
 * under a production or none, pinned, and private unless shared with the team.
 *
 * `?new=1` opens with the composer focused — the top bar's Notepad button
 * lands here; `?note=<id>` opens that note in the side document.
 */
import { NotepadStudio, type Note } from '../../components/notes/NotepadStudio';
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Notes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const params = await searchParams;
  const title = <>Note<em>pad</em></>;
  const session = await readSession();
  if (session === null) return <PageShell active="notepad" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [notes, projects] = await Promise.all([
    apiFetch<{ notes?: Note[] }>(session, '/v1/notes').catch(() => null),
    apiFetch<{ projects?: { id: string; title: string }[] }>(session, '/v1/projects?limit=200').catch(() => null),
  ]);
  if (notes === null || !notes.ok) return <PageShell active="notepad" title={title} crumb="Could not be read"><ApiUnreachable what="your notes." /></PageShell>;
  const productions = projects !== null && projects.ok ? (projects.body.projects ?? []).map((p) => ({ id: p.id, title: p.title })) : null;
  const one = (v: string | string[] | undefined): string => (typeof v === 'string' ? v : '');
  return (
    <PageShell active="notepad" title={title} crumb="Your notes" bare keepCrumbs>
      <NotepadStudio initial={notes.body.notes ?? []} productions={productions}
        startNew={one(params['new']) === '1'} open={one(params['note'])} />
    </PageShell>
  );
}
