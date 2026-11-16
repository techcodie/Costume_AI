/**
 * The desk's NOTEPAD (Update 3, Prompt 4b; preview25 `notesHTML`). `?note=<id>`
 * opens one note — the Team tab links each assigned note this way.
 */
import type { Metadata } from 'next';

import { DeskNotes } from '../../../components/DeskNotes';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Notepad — Tailor Desk' };

export default async function DeskNotesPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const sp = await searchParams;
  const note = typeof sp['note'] === 'string' && sp['note'] !== '' ? sp['note'] : null;
  return <TailorShell tab="notes">{() => <DeskNotes initialNote={note} />}</TailorShell>;
}
