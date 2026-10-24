'use client';

import Link from 'next/link';

/** The only interactive piece of the printable study board: print it (or save
 * it as a PDF through the browser's own print dialog), or go back to the board
 * to change something. On screen only — `.no-print` hides it on paper. */
export function PresentToolbar({ boardId }: { boardId: string | null }): React.ReactElement {
  return (
    <div className="print-sheet__toolbar no-print">
      {boardId !== null ? (
        <button type="button" className="button" data-testid="study-sheet-print" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      ) : null}
      <Link
        className="button button--ghost students-button-link"
        data-testid="study-sheet-back"
        href={boardId === null ? '/students/moodboards' : `/students/moodboards?board=${boardId}`}
      >
        Back to your boards
      </Link>
    </div>
  );
}
