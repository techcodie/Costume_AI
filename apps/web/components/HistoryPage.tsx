/**
 * REVISION HISTORY — and the page has to say what kind.
 *
 * "Revision history" everywhere else in software means STORED VERSIONS: a
 * sequence of saved copies you can restore. This is not that, and a user who
 * assumes it is will assume a revert restores a snapshot.
 *
 * A breakdown here is `parse + operations`, computed on read. Nothing is
 * saved at any point in time; a state is what you get by replaying the log up
 * to a point. So the page says so, at the top, in the panel rather than in a
 * tooltip — because the difference changes what a revert means, and a user
 * finds that out at the moment it is most expensive.
 *
 * TWO HISTORIES, side by side and never merged:
 *
 *   THIS BREAKDOWN   edits and parses of one script
 *   DRAFTS           the scripts in the project — a new draft is a new script
 *
 * They are different events with different consequences. One list would invite
 * one revert button over both, and "undo this merge" and "undo this draft"
 * are not the same operation.
 */
'use client';

import { Why } from './Why';
import { useCallback, useState } from 'react';

import { utcDateTime } from '../lib/format';

export interface HistoryEntry {
  at: string;
  author: { id: string | null; email: string | null };
  source: 'operation' | 'parse';
  kind: string;
  seq: number | null;
  detail: Record<string, unknown>;
  undoes: number | null;
  undoneBy: number | null;
  parserVersionBefore: string | null;
  parserVersionAfter: string | null;
  sceneCountBefore: number | null;
  sceneCountAfter: number | null;
}

export interface ScriptHistory {
  scriptId: string;
  entries: HistoryEntry[];
  parseHistoryComplete: boolean;
  model: string;
}

export interface DraftRow {
  id: string;
  filename: string | null;
  uploadedAt: string;
  sceneCount: number | null;
  pageCount: number | null;
  parserVersion: string;
  stale: boolean;
}

/** What each entry is called on screen. A kind nobody has named shows its key. */
const LABEL: Record<string, string> = {
  merge: 'Scenes merged',
  add: 'Scene added',
  approve: 'Scene approved',
  undo: 'Reverted',
  override: 'Field overridden',
  costume_split: 'Costume split',
  costume_join: 'Costume joined',
  tag: 'Tagged',
  untag: 'Tag removed',
  /* In the words the story-day question offered, so an answer reads back as given. */
  story_day_examined: 'Story day: same night',
  story_day_start: 'Story day: a new day starts',
  story_day_continue: 'Story day: the same day',
  correct_heading: 'Scene heading corrected',
  parse: 'Parsed',
  reparse: 'Re-parsed',
};

/*
 * This page's format was the right one and was the only one using it. It now
 * comes from `lib/format`, so the printed breakdown and the measurements form
 * say the same thing rather than each picking their own — see the reasoning
 * there. Kept as a local alias because every call site below reads `when(...)`.
 */
const when = utcDateTime;

/** Never "system", never a blank. An unattributed row says it is unattributed. */
function who(author: HistoryEntry['author']): string {
  return author.email ?? 'no signed-in user (development shim)';
}

export function HistoryPage({
  history, drafts, currentScriptId, onRevert,
}: {
  history: ScriptHistory;
  drafts: DraftRow[];
  currentScriptId: string;
  onRevert: (seq: number) => Promise<string | null>;
}): React.ReactElement {
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const revert = useCallback(async (seq: number) => {
    setBusy(seq);
    setError(null);
    const failed = await onRevert(seq);
    setBusy(null);
    if (failed !== null) setError(failed);
  }, [onRevert]);

  return (
    <div className="history" data-testid="history">
      {/*
        THE MODEL, stated before the list. Not a footnote: it is the difference
        between "restore a saved version" and "append an instruction that
        cancels an earlier one", and only the second is what happens here.
      */}
      <section className="panel" data-testid="history-model">
        <div className="panel__eyebrow panel__eyebrow--phrase">How this is stored</div>
        <h2 className="panel__headline">This is replayed, not snapshotted</h2>
        <p className="panel__detail">
          A breakdown is the parse plus every edit, applied in order when it is read.
        </p>
        <Why>
          No copy of it is saved at any point, so there is no version to restore — reverting an
          entry appends a new entry that cancels it, and the list below never gets shorter.
        </Why>
      </section>

      <div className="history__columns">
        <section className="panel" data-testid="history-breakdown">
          <div className="panel__eyebrow">THIS BREAKDOWN</div>
          <h2 className="panel__headline">Edits and parses</h2>

          {!history.parseHistoryComplete ? (
            <p className="panel__detail panel__detail--warn" data-testid="history-incomplete">
              Parses before this feature existed were not recorded and are not shown. This list
              is not the whole story for this script, and the missing entries cannot be
              reconstructed — a re-parsed script no longer stores the version that first parsed it.
            </p>
          ) : null}

          {error !== null ? (
            <p className="sheet-bar__merge-error" role="alert" data-testid="history-error">{error}</p>
          ) : null}

          {history.entries.length === 0 ? (
            <p className="panel__detail" data-testid="history-empty">
              Nothing has been recorded against this breakdown.
            </p>
          ) : (
            <ol className="history__list">
              {history.entries.map((entry) => (
                <li
                  key={`${entry.source}-${entry.seq ?? entry.at}`}
                  className={`history__entry history__entry--${entry.source}`}
                  data-testid="history-entry"
                  data-source={entry.source}
                  data-kind={entry.kind}
                  data-seq={entry.seq ?? ''}
                  data-undone={entry.undoneBy !== null ? 'true' : 'false'}
                >
                  <div className="history__when">{when(entry.at)}</div>
                  <div className="history__what">
                    <span className="history__kind">{LABEL[entry.kind] ?? entry.kind}</span>
                    {entry.seq !== null ? (
                      <span className="history__seq">#{entry.seq}</span>
                    ) : null}
                    {entry.undoes !== null ? (
                      <span className="history__ref">cancels #{entry.undoes}</span>
                    ) : null}
                    {/*
                      MARKED, NOT HIDDEN. Removing an undone entry would leave
                      gaps in the sequence numbers displayed beside the others,
                      and would lose who undid it.
                    */}
                    {entry.undoneBy !== null ? (
                      <span className="history__undone" data-testid="history-undone">
                        reverted by #{entry.undoneBy}
                      </span>
                    ) : null}
                  </div>

                  {entry.source === 'parse' ? (
                    <div className="history__parse" data-testid="history-parse-detail">
                      {/*
                        THE VERSION EITHER SIDE. `scripts.parser_version` holds
                        only the current one, so without this row the version a
                        breakdown came from is gone the moment it is replaced.
                      */}
                      {entry.parserVersionBefore === null ? (
                        <span>parser {entry.parserVersionAfter} · first parse</span>
                      ) : (
                        <span data-testid="history-versions">
                          parser {entry.parserVersionBefore} → {entry.parserVersionAfter}
                        </span>
                      )}
                      <span>
                        {entry.sceneCountBefore === null
                          ? `${entry.sceneCountAfter} scenes`
                          : `${entry.sceneCountBefore} → ${entry.sceneCountAfter} scenes`}
                      </span>
                    </div>
                  ) : null}

                  <div className="history__who">{who(entry.author)}</div>

                  {/*
                    Only an operation can be reverted, and only once. A parse is
                    not an edit — undoing one would mean re-parsing with an
                    older parser, which we do not keep and would not run.
                  */}
                  {entry.source === 'operation'
                    && entry.kind !== 'undo'
                    && entry.undoneBy === null
                    && entry.seq !== null ? (
                      <button
                        type="button"
                        className="button button--ghost"
                        data-testid="history-revert"
                        data-seq={entry.seq}
                        disabled={busy !== null}
                        onClick={() => { void revert(entry.seq ?? 0); }}
                      >
                        {busy === entry.seq ? 'Reverting…' : 'Revert'}
                      </button>
                    ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="panel" data-testid="history-drafts">
          <div className="panel__eyebrow">DRAFTS</div>
          <h2 className="panel__headline">Scripts in this project</h2>
          <p className="panel__detail">
            A revision of the screenplay is a new script, not a change to this one.
          </p>
          <Why>Its breakdown and its edits are its own — nothing here reverts.</Why>
          <ol className="history__list">
            {drafts.map((draft) => (
              <li
                className="history__entry"
                key={draft.id}
                data-testid="history-draft"
                data-current={draft.id === currentScriptId ? 'true' : 'false'}
              >
                <div className="history__when">{when(draft.uploadedAt)}</div>
                <div className="history__what">
                  <span className="history__kind">{draft.filename ?? 'unnamed upload'}</span>
                  {draft.id === currentScriptId ? (
                    <span className="history__ref">shown above</span>
                  ) : null}
                  {draft.stale ? (
                    <span className="history__undone">older parser ({draft.parserVersion})</span>
                  ) : null}
                </div>
                <div className="history__who">
                  {draft.sceneCount === null ? 'not parsed' : `${draft.sceneCount} scenes`}
                  {draft.pageCount === null ? '' : ` · ${draft.pageCount} ${draft.pageCount === 1 ? 'page' : 'pages'}`}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
