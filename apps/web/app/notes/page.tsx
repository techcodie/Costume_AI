/**
 * THE TEACHER'S NOTEPAD (his 30 November top bar: "Notepad: coming soon (to
 * be defined)"). A person's own notes: kept as typed, filed under a production
 * or none, pinned, and private unless shared with the team.
 *
 * Built in his 2 December look (the pc- design) until he sends one.
 * `?new=1` opens a new note with its title focused — the top bar's Notepad
 * button lands here; `?note=<id>` opens that note.
 */
import { NotesBoard } from '../../components/notes/NotesBoard';
import type { Note } from '../../components/notes/NotesBoard';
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
      <NotesBoard initial={notes.body.notes ?? []} productions={productions}
        startNew={one(params['new']) === '1'} open={one(params['note'])} />
    </PageShell>
  );
}
