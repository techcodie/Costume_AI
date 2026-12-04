/**
 * A NOTEPAD NOTE, FOR PAPER: its title, where it is filed, who wrote it and
 * when, and the note exactly as typed. Signed out it refuses rather than
 * printing a password field (NoSessionPrint); a note this person may not read
 * prints a sentence saying so, never an empty sheet.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../measurements/specs/[id]/print/PrintButtonClient';
import type { Note } from '../../../../components/notes/NotepadStudio';
import { ApiUnreachable, NoSessionPrint } from '../../../../components/StatePanels';
import { dayTime } from '../../../../lib/consult';
import { apiFetch, readSession } from '../../../../lib/proxy';
import { noteTitle } from '../../../../lib/notepad';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Note — print' };

export default async function NotePrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this note" />;
  const { id } = await params;
  const r = await apiFetch<{ note?: Note; error?: string }>(session, `/v1/notes/${encodeURIComponent(id)}`).catch(() => null);
  if (r === null || (!r.ok && r.status !== 404)) return <main className="print-sheet"><ApiUnreachable what="this note." /></main>;
  const note = r.ok ? r.body.note : undefined;
  if (note === undefined) {
    return <main className="print-sheet"><p data-testid="note-print-missing">That note is not one you can read.</p></main>;
  }
  return (
    <main className="print-sheet" data-testid="note-print-sheet" data-note={note.id}>
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={`/notes?note=${note.id}`} backLabel="Back to the notepad" /></div>
      <header className="print-sheet__header">
        <h1 className="print-sheet__title" data-testid="note-print-title">{noteTitle(note.title, note.body)}</h1>
        <dl className="print-sheet__meta">
          <dt>Production</dt><dd>{note.projectTitle ?? 'None'}</dd>
          <dt>Written by</dt><dd>{note.author}</dd>
          <dt>Last changed</dt><dd>{dayTime(note.updatedAt)}</dd>
          <dt>Shared</dt><dd>{note.shared ? 'With the team' : 'Only its author reads it'}</dd>
        </dl>
      </header>
      {note.body.trim() === '' ? <p className="print-sheet__unset">No text written.</p>
        : <div className="desk__print-body" data-testid="note-print-body" style={{ whiteSpace: 'pre-wrap' }}>{note.body}</div>}
    </main>
  );
}
