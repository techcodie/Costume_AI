/**
 * STUDY BOARDS — the Students workspace's own moodboard, not the Designer's
 * with a new title.
 *
 * ── WHY STUDENTS GET A DIFFERENT BOARD ──
 *
 * A designer's board belongs to something the script defines: a character, or
 * one costume, in a production with a schedule and a budget (/moodboards). A
 * student's board belongs to a QUESTION — "1920s Bengal silhouettes", "a
 * surreal editorial concept" — and what a student does with it is study and
 * present it: write what the board is for, pick out its colours, mark what they
 * noticed on each image, crop a detail worth keeping, credit the sources, and
 * hand in one printable page. That is this page. See packages/db 0085 and
 * apps/api/src/routes/study-boards.ts for the data.
 *
 * ── WHAT IS SHARED, ON PURPOSE ──
 *
 * The pins themselves. A study board's images are the same `moodboard_images`
 * rows, uploaded by the same presign-then-register sequence and annotated
 * through the same routes, so a pin behaves identically in either workspace.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ──
 *
 * No assignment, course, deadline or grade: none exists in the schema yet
 * (docs/students-workspace-backend-handoff.md), and a board that showed one
 * would be showing an invented fact. No AI anywhere on this page — the colours
 * are pixel arithmetic in the browser, and it says so.
 *
 * Server component for the first load, the same shape as /moodboards: read the
 * session, fetch once, hand off to the client for everything after.
 */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { ReferencePictures } from '../../../components/ReferencePictures';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { StudentMoodboards } from '../../../components/StudentMoodboards';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import type { StudyBoardListResponse } from '../../../lib/api';

export const dynamic = 'force-dynamic';

type Load =
  | { kind: 'ok'; data: StudyBoardListResponse }
  | { kind: 'unreachable' }
  | { kind: 'refused'; message: string };

async function loadStudyBoards(session: NonNullable<Awaited<ReturnType<typeof readSession>>>): Promise<Load> {
  try {
    const result = await apiFetch<StudyBoardListResponse & { error?: string }>(
      session, `/v1/projects/${session.projectId}/study-boards`,
    );
    if (result.ok) return { kind: 'ok', data: result.body };
    // A 500 IS NOT AN EMPTY LIST — see lib/proxy.ts `unreadable`. And a 4xx is
    // not one either: it is a refusal, said in the server's own words.
    if (unreadable(result)) return { kind: 'unreachable' };
    return { kind: 'refused', message: result.body.error ?? `the server answered ${result.status}` };
  } catch {
    return { kind: 'unreachable' };
  }
}

export default async function StudentMoodboardsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const load = session === null ? null : await loadStudyBoards(session);

  return (
    <PageShell
      active="student-moodboards" workspace="students"
      title={<>Mood<em>boards</em></>}
      crumb={<span data-testid="student-moodboards-crumb">{session === null ? 'Not signed in'
              : load?.kind === 'ok' ? 'Study boards for your coursework'
                : 'Your study boards could not be read'}</span>}
    >

    {session === null ? <NoSession /> : null}
    {load?.kind === 'unreachable' ? (
      <ApiUnreachable what="an empty page here would look exactly like a student with no study boards yet." />
    ) : null}
    {load?.kind === 'refused' ? (
      <section className="panel panel--error" data-testid="student-moodboards-refused">
        <div className="panel__eyebrow">COULD NOT LOAD YOUR BOARDS</div>
        <h2 className="panel__headline">The server refused the request</h2>
        <p className="panel__detail">{load.message}</p>
      </section>
    ) : null}
    {load?.kind === 'ok' ? (
      <>
        {/* preview36's head for a student's boards (`renderCastMood`, design 16364). The study library — the
            production's references, a page beyond preview36's lists — sits here, where its pictures are pinned. */}
        <header className="stu__head stu__head--page" data-testid="student-moodboards-head">
          <div>
            <h2 className="stu__title">My moodboards</h2>
            <p className="stu__lede">Collect references for a role or your own style — from your uploads and the study library.</p>
          </div>
          <div className="stu__actions">
            <Link className="button button--ghost button--sm" href="/students/library" data-testid="student-moodboards-library">Study library</Link>
          </div>
        </header>
        <ReferencePictures><StudentMoodboards initial={load.data} /></ReferencePictures>
      </>
    ) : null}
    </PageShell>
  );
}
