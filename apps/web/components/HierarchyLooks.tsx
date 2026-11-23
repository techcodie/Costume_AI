'use client';

/**
 * THE TEAM-HIERARCHY WORKSPACE'S LOOKS AND REVIEW TABS (preview36 `pwLooks`,
 * `pwReview` and `feedbackGrid`, design 15743–15815).
 *
 * Read from the look reviews the team already saves (`GET
 * /v1/look-reviews/projects/:id`), never a copy: every look of the production
 * with where its review stands, then the looks waiting for review and the
 * team's notes. Each card opens that look in the production's review desk
 * (`/projects/<id>/looks`), where notes and approvals are written — this view
 * reads, so it is not a second desk that could disagree with the first.
 *
 * "Waiting for review" on the Review tab is the API's own verdict on each look
 * (`awaitingNotes`, the reviewer portal's rule), not a rule restated here.
 *
 * Not built, by decision: the design's "AI look generator" on the Looks tab
 * (the audit's Parked list, 4) and its "Send to team" dialog — notes reach
 * people from the desk, which already names who a round is for.
 */
import Link from 'next/link';
import { useState } from 'react';

import { hrefFor } from '../lib/entities';
import { STATUS_LABEL, type LookStatus } from '../lib/look-reviews';
import type { LookSketchFacts } from '../lib/look-sketch';
import { formatDay } from '../lib/sizes';
import { LookSketch } from './LookSketch';
import { ServerImage } from './ServerMedia';
import { Tally } from './Tally';

export interface WorkspaceRound {
  id: string; kind: 'notes' | 'approved'; byName: string; asRole: string; note: string; at: string;
  markers: { n: number; note: string }[];
}

export interface WorkspaceLook {
  costumeId: string; characterId: string; characterName: string; name: string;
  /** '' when the look has no picture yet. */
  pictureFileId: string;
  status: LookStatus;
  /** The API's verdict: a picture to look at, and its newest round is not an approval. */
  awaitingNotes: boolean;
  sketch: LookSketchFacts | null;
  rounds: WorkspaceRound[];
}

const ROLE_WORD: Readonly<Record<string, string>> = {
  designer: 'Designer', assistant: 'Assistant', director: 'Director', producer: 'Producer',
  cast: 'Cast', crew: 'Crew', production_house: 'Production house',
};
const FILTERS: readonly ('all' | LookStatus)[] = ['all', 'waiting', 'changes', 'approved'];

/**
 * Where a look is reviewed: the production's review desk — or, given
 * `deskHref`, that desk's address with the look's id after it (the production
 * house's portal, whose token cannot open the team's desk). Default unchanged.
 */
function reviewHref(projectId: string, l: WorkspaceLook, deskHref?: string): string {
  if (deskHref !== undefined) return `${deskHref}${encodeURIComponent(l.costumeId)}`;
  return hrefFor('production', projectId, { view: 'looks', query: { character: l.characterId, look: l.costumeId } });
}

function LookCard({ projectId, look, deskHref }: { projectId: string; look: WorkspaceLook; deskHref?: string }): React.ReactElement {
  const markers = look.rounds.reduce((n, r) => n + r.markers.length, 0);
  return (
    <li className="hws__look" data-testid="hws-look" data-look={look.costumeId} data-status={look.status}>
      <div className="hws__art">
        {look.pictureFileId !== '' ? <ServerImage fileId={look.pictureFileId} alt={`${look.name}, ${look.characterName}`} className="hws__pic" />
          : look.sketch === null ? <span className="hws__nopic">No picture yet</span>
            : <LookSketch name={look.name} sketch={look.sketch} size="sm" />}
      </div>
      <div className="hws__look-body">
        <b>{look.name}</b>
        <small>{look.characterName}{markers === 0 ? '' : ` · ${markers} marker${markers === 1 ? '' : 's'}`}</small>
        <span className={`lrv__status is-${look.status}`} data-testid="hws-look-status">{STATUS_LABEL[look.status]}</span>
        <Link className="button button--ghost button--sm" href={reviewHref(projectId, look, deskHref)} data-testid="hws-look-review">Review</Link>
      </div>
    </li>
  );
}

export function HierarchyLooks({ projectId, looks, deskHref }: { projectId: string; looks: readonly WorkspaceLook[]; deskHref?: string }): React.ReactElement {
  const [filter, setFilter] = useState<'all' | LookStatus>('all');
  const count = (s: LookStatus): number => looks.filter((l) => l.status === s).length;
  const shown = filter === 'all' ? looks : looks.filter((l) => l.status === filter);
  if (looks.length === 0) {
    return <p className="prj__empty" data-testid="hws-looks-none"><b>No looks yet.</b> A look is designed on a character&rsquo;s page, and appears here with its review.</p>;
  }
  return (
    <div className="hws__stack" data-testid="hws-looks">
      <div className="dhome__tiles">
        <div className="dhome__tile"><span className="dhome__label">Looks</span><strong data-testid="hws-kpi-looks"><Tally value={looks.length} /></strong></div>
        <div className="dhome__tile"><span className="dhome__label">{STATUS_LABEL.waiting}</span><strong><Tally value={count('waiting')} /></strong></div>
        <div className="dhome__tile"><span className="dhome__label">{STATUS_LABEL.changes}</span><strong><Tally value={count('changes')} /></strong></div>
        <div className="dhome__tile"><span className="dhome__label">{STATUS_LABEL.approved}</span><strong><Tally value={count('approved')} /></strong></div>
      </div>
      <div className="hws__chips" role="group" aria-label="Show looks">
        {FILTERS.map((f) => (
          <button key={f} type="button" className={`hws__chip${filter === f ? ' is-on' : ''}`} aria-pressed={filter === f}
            data-testid={`hws-filter-${f}`} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : STATUS_LABEL[f]}</button>
        ))}
      </div>
      {shown.length === 0 ? <p className="prj__muted" data-testid="hws-looks-filtered-none">No look has this status.</p> : (
        <ul className="hws__looks">{shown.map((l) => <LookCard key={l.costumeId} projectId={projectId} look={l} deskHref={deskHref} />)}</ul>
      )}
    </div>
  );
}

export function HierarchyReview({ projectId, looks, deskHref }: { projectId: string; looks: readonly WorkspaceLook[]; deskHref?: string }): React.ReactElement {
  const waiting = looks.filter((l) => l.awaitingNotes);
  /* Every note round, newest first by its time, then by its id so equal times keep one order. */
  const notes = looks.flatMap((l) => l.rounds.filter((r) => r.kind === 'notes').map((r) => ({ look: l, round: r })))
    .sort((a, b) => b.round.at.localeCompare(a.round.at) || b.round.id.localeCompare(a.round.id));
  return (
    <div className="hws__stack" data-testid="hws-review">
      <section className="hws__panel">
        <h3 className="hws__panel-title">Looks waiting for review <span className="tprof__pill" data-testid="hws-waiting-count">{waiting.length}</span></h3>
        {waiting.length === 0 ? <p className="prj__muted" data-testid="hws-waiting-none">Nothing is waiting. A look waits once its picture is added and until it is approved.</p> : (
          <ul className="hws__looks">{waiting.map((l) => <LookCard key={l.costumeId} projectId={projectId} look={l} deskHref={deskHref} />)}</ul>
        )}
      </section>
      <section className="hws__panel">
        <h3 className="hws__panel-title">Notes from the team</h3>
        {notes.length === 0 ? <p className="prj__muted" data-testid="hws-notes-none">No notes yet. Notes from cast, director and producer appear here.</p> : (
          <ul className="hws__notes">
            {notes.map(({ look, round }) => (
              <li key={round.id} className="hws__note" data-testid="hws-note" data-round={round.id}>
                <div className="hws__note-head"><b>{round.byName}</b><small>{ROLE_WORD[round.asRole] ?? round.asRole} · {formatDay(round.at)}</small></div>
                <p>{round.markers[0]?.note ?? (round.note === '' ? 'Notes on the look.' : round.note)}</p>
                <div className="hws__note-foot">
                  <span className="tprof__chip">{look.name}</span>
                  {round.markers.length === 0 ? null : <span className="tprof__chip">{round.markers.length} marker{round.markers.length === 1 ? '' : 's'}</span>}
                  <Link href={reviewHref(projectId, look, deskHref)} data-testid="hws-note-open">Open look</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
