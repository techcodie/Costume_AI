/**
 * Which draft is on screen, and how to reach the others.
 *
 * MULTIPLE SCRIPTS PER PROJECT IS THE NORMAL CASE — a revision IS a new script,
 * and the old draft stays. Nothing here deletes or overwrites: the schema has
 * always supported the history and this is what makes it navigable.
 *
 * It also closes the gap that produced the bug it was built alongside. When the
 * page silently showed "the project's scenes", a second upload made the contact
 * sheet grow without anything on screen saying which script it was reading.
 */
'use client';

export interface Draft {
  id: string;
  filename: string | null;
  sceneCount: number | null;
  pageCount: number | null;
  uploadedAt: string;
  parserVersion?: string;
  /** Parsed by an older parser than the one running. */
  stale?: boolean;
}

function when(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export function DraftPicker({
  drafts, currentId, onPick,
}: {
  drafts: Draft[];
  currentId: string | null;
  onPick: (id: string) => void;
}): React.ReactElement | null {
  if (drafts.length === 0) return null;
  const current = drafts.find((d) => d.id === currentId) ?? null;

  return (
    <div className="drafts" data-testid="draft-picker">
      <span className="drafts__label">SCRIPT</span>
      <span className="drafts__current" data-testid="current-draft">
        {current?.filename ?? 'untitled'}
      </span>
      <span className="drafts__meta">
        {current === null ? null : (
          <>
            {current.sceneCount ?? '—'} scenes · {current.pageCount ?? '—'} pages ·
            uploaded {when(current.uploadedAt)}
          </>
        )}
      </span>

      {drafts.length > 1 ? (
        <label className="drafts__switch">
          {/* Newest first. The older drafts are kept, not replaced — this is
              where you go back to the one the department already marked up. */}
          <span>{drafts.length} drafts</span>
          <select
            data-testid="draft-select"
            value={currentId ?? ''}
            onChange={(e) => onPick(e.target.value)}
          >
            {drafts.map((d, i) => (
              <option key={d.id} value={d.id}>
                {i === 0 ? '● ' : ''}{d.filename ?? 'untitled'} — {d.sceneCount ?? '—'} scenes,{' '}
                {when(d.uploadedAt)}{d.stale === true ? ' · older parser' : ''}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
