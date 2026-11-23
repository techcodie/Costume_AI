'use client';

/**
 * MAKE A MOODBOARD FROM AN ASSIGNMENT (Appendix J, J.6): a study board named
 * for the assignment, its instructions as the board's brief, opened at once.
 *
 * Over the study boards' own route (`POST /v1/projects/:id/study-boards`,
 * through `/api/study-boards`, the session's production). The board does NOT
 * remember which assignment it came from: no column relates the two yet
 * (packages/db 0085; the submission holds a production or a file), so this
 * button can start the board and nothing more, and says nothing more.
 *
 * A name the API would refuse is refused there, in its words, never cut short
 * here; instructions longer than a brief holds are left for the student to
 * summarise rather than truncated.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** The study board's own limit on a brief (apps/api/src/routes/study-boards.ts). */
const MAX_BRIEF = 1000;

export function AssignmentBoard({ title, instructions }: { title: string; instructions: string | null }): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const brief = instructions !== null && instructions.trim() !== '' && instructions.length <= MAX_BRIEF ? instructions : null;

  const make = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await fetch('/api/study-boards', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(brief === null ? { name: title } : { name: title, brief }),
      });
      const b = await r.json().catch(() => ({})) as { id?: unknown; error?: unknown };
      if (!r.ok || typeof b.id !== 'string') {
        setProblem(typeof b.error === 'string' ? b.error : `The studio answered ${r.status}. No board was made.`);
        return;
      }
      router.push(`/students/moodboards?board=${encodeURIComponent(b.id)}`);
    } catch {
      setProblem('The studio could not be reached. No board was made.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tlib__dialog-actions" data-testid="assignment-board">
      <button type="button" className="button button--ghost button--sm" disabled={busy} onClick={() => { void make(); }} data-testid="assignment-make-board">
        Make a moodboard for this
      </button>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="assignment-board-problem">{problem}</p>}
    </div>
  );
}
