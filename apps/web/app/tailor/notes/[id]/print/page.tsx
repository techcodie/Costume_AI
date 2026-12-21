/**
 * A NOTE, PRINTED (A4) — the Notepad's "Lock & generate PDF" (Update 3, Prompt
 * 4b; preview25 `notesHTML`): the workshop's head, the note's title and tags,
 * its text, and "Locked <date> · <workshop>". A note that is not locked prints
 * too, and its foot says it can still change.
 *
 * A scene is named from the production's breakdown by its key; a key the
 * breakdown no longer has is said, never dropped.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../measurements/specs/[id]/print/PrintButtonClient';
import { HeadingWithMark } from '../../../../../components/CorrectedMark';
import { SamplePrintNote } from '../../../../../components/SamplePrintNote';
import { DeskPrintFailed, DeskPrintGate } from '../../../../../components/TailorShell';
import type { DeskMe, Note, ProductionBreakdown } from '../../../../../lib/desk';
import { deskFetch, readTailorSession } from '../../../../../lib/tailor-session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Note — print' };

const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default async function DeskNotePrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readTailorSession();
  if (session === null) return <DeskPrintGate what="this note" closed={false} />;
  const { id } = await params;
  let me: DeskMe;
  let note: Note | undefined;
  /* The scene line: the breakdown's scene (its heading drawn with the corrected mark), or why there is none. */
  let scene: { said: string } | { number: string; scene: ProductionBreakdown['scenes'][number] } | null = null;
  try {
    const [notes, mine] = await Promise.all([deskFetch<{ notes: Note[] }>(session, '/notes'), deskFetch<DeskMe>(session, '/me')]);
    if (notes.status === 401 || mine.status === 401) return <DeskPrintGate what="this note" closed />;
    if (!notes.ok || !mine.ok) return <DeskPrintFailed what="this note" />;
    me = mine.body;
    note = notes.body.notes.find((n) => n.id === id);
    if (note !== undefined && note.sceneKey !== null && note.projectId !== null) {
      const key = note.sceneKey;
      const b = await deskFetch<ProductionBreakdown>(session, `/productions/${encodeURIComponent(note.projectId)}/breakdown`);
      const s = b.ok ? b.body.scenes.find((x) => x.key === key) : undefined;
      scene = !b.ok ? { said: 'The scene could not be read just now' } : s === undefined ? { said: 'A scene this script no longer has' } : { number: s.number, scene: s };
    }
  } catch {
    return <DeskPrintFailed what="this note" />;
  }
  if (note === undefined) {
    return <main className="print-sheet"><p data-testid="desk-note-print-missing">That note is not on this desk.</p></main>;
  }
  const w = me.workshop;
  const where = w.address ?? w.city;
  return (
    <main className="print-sheet" data-testid="desk-note-print" data-note={note.id}>
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={`/tailor/notes?note=${note.id}`} backLabel="Back to the notepad" /></div>
      <SamplePrintNote demo={me.demo} />
      <header className="print-sheet__header">
        <p className="print-sheet__org">{where === null ? w.name : `${w.name} · ${where}`}</p>
        <h1 className="print-sheet__title" data-testid="desk-note-print-title">{note.title ?? 'Untitled note'}</h1>
        <dl className="print-sheet__meta">
          {note.production === null ? null : <><dt>Production</dt><dd>{note.production}</dd></>}
          {scene === null ? null : (
            <><dt>Scene</dt><dd data-testid="desk-note-print-scene">{'said' in scene ? scene.said : <>{scene.number} · <HeadingWithMark scene={scene.scene} empty="" /></>}</dd></>
          )}
          {note.character === null ? null : <><dt>Character</dt><dd>{note.character}</dd></>}
          {note.assignee === null ? null : <><dt>Assigned to</dt><dd>{note.assignee}</dd></>}
        </dl>
      </header>
      {note.body === null ? <p className="print-sheet__unset">No text written.</p> : <div className="desk__print-body" data-testid="desk-note-print-body">{note.body}</div>}
      <p className="print-sheet__footer" data-testid="desk-note-print-foot">
        {note.lockedAt === null ? `Not locked — this note can still change · ${w.name}` : `Locked ${day(note.lockedAt)} · ${w.name}`}
      </p>
    </main>
  );
}
