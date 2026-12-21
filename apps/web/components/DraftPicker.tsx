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

import { useEffect, useState } from 'react';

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

/**
 * A TIMESTAMP CANNOT BE RENDERED ON THE SERVER, and this one was.
 *
 * `toLocaleString(undefined, …)` asks the runtime for its own locale and its
 * own time zone. Node answers one way and the browser answers another, so the
 * server sent `15 Aug, 01:24` and the client rendered `Aug 15, 01:24 AM`:
 *
 *     Error: Hydration failed because the server rendered text didn't match
 *     the client. As a result this tree will be regenerated on the client.
 *
 * React then threw away the whole `<ScenePage>` subtree and rebuilt it. Nothing
 * looked broken, which is the problem — it is a real error, it fires on every
 * load, and the next person to see a rendering oddity on this page will spend
 * an afternoon on it before finding this.
 *
 * TWO THINGS DIFFER, and only one of them can be fixed by choosing better
 * arguments. The FORMAT is fixable: pin the locale and it is the same string
 * everywhere. The ZONE is not — the server does not know where the reader is,
 * and there is no correct value for it to guess.
 *
 * So the zone is not guessed. The first render, on both sides, is UTC and says
 * so; after mount the client re-renders in the reader's own zone. Server HTML
 * and first client render are then byte-identical by construction, which is
 * what hydration actually requires. The visible value changes once, from a
 * labelled UTC time to a local one, which is honest in a way that a silently
 * server-zoned clock is not.
 */
function when(iso: string, zone: 'utc' | 'local'): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const formatted = at.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    ...(zone === 'utc' ? { timeZone: 'UTC' } : {}),
  });
  return zone === 'utc' ? `${formatted} UTC` : formatted;
}

/** False during SSR and on the first client render, true after mount. */
function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  return mounted;
}

export function DraftPicker({
  drafts, currentId, onPick,
}: {
  drafts: Draft[];
  currentId: string | null;
  onPick: (id: string) => void;
}): React.ReactElement | null {
  // Before every early return: a hook may not run conditionally.
  const zone = useMounted() ? 'local' : 'utc';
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
            {current.sceneCount ?? '—'} {current.sceneCount === 1 ? 'scene' : 'scenes'} · {current.pageCount ?? '—'} {current.pageCount === 1 ? 'page' : 'pages'} ·
            uploaded {when(current.uploadedAt, zone)}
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
                {when(d.uploadedAt, zone)}{d.stale === true ? ' · older parser' : ''}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
