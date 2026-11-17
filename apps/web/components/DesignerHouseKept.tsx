'use client';

/**
 * DESIGNER HOUSE'S BROWSER-KEPT PARTS: the team a hierarchy card draws, and
 * where each production's proposal stands on the "Prepare a proposal" page.
 * Both are read from this browser (`lib/project-preview.ts`) and say so.
 */
import Link from 'next/link';

import {
  PROJECT_COLLECTIONS, dayLabel, teamTree, type ProposalDoc, type TeamBranch, type TeamMember,
} from '../lib/project-preview';
import { projectKey } from '../lib/preview-store';
import { usePreviewDoc } from '../lib/use-preview-doc';

/**
 * preview36's mini tree — house, production, designer, assistants — drawn
 * from the team kept for the production: its top-level members (whoever
 * reports to nobody here) and the people who report to each, by id.
 */
export function KeptTeamTree({ projectId, title, houseName }: {
  projectId: string;
  title: string;
  houseName: string | null;
}): React.ReactElement {
  const { state, value: team } = usePreviewDoc<TeamMember[]>(projectKey(projectId, PROJECT_COLLECTIONS.team), []);
  const person = (m: TeamMember): React.ReactNode => <><b>{m.name || 'Unnamed'}</b>{m.role === '' ? null : <small> · {m.role}</small>}</>;
  return (
    <div className="dhp__tree" data-testid="designer-hierarchy-tree">
      <span className="dhp__tree-row dhp__tree-row--house">{houseName ?? 'No production house set'}</span>
      <span className="dhp__tree-row dhp__tree-row--project">{title}</span>
      {state === 'loading' ? <span className="dhp__tree-note" aria-live="polite">Reading the team kept in this browser…</span>
        : state === 'unavailable' ? <span className="dhp__tree-note" role="alert" data-testid="preview-refused">This browser could not read the team kept in it.</span>
          : team.length === 0 ? (
            <span className="dhp__tree-note" data-testid="designer-hierarchy-empty">
              No team kept in this browser yet. <Link href={`/projects/${projectId}/edit?tab=team`}>Add the team</Link>
            </span>
          ) : (
            <ul className="dhp__tree-top">
              {teamTree(team).map(({ member: m, under }: TeamBranch) => (
                <li key={m.id} data-testid="designer-hierarchy-member" data-member={m.id}>
                  {person(m)}
                  {under.length === 0 ? null : (
                    <ul>
                      {under.map(({ member: r, under: below }) => (
                        <li key={r.id} data-testid="designer-hierarchy-member" data-member={r.id}>
                          {person(r)}
                          {below.length === 0 ? null : <small className="dhp__tree-more"> · {below.length} report{below.length === 1 ? 's' : ''} to them</small>}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
      {state === 'ready' ? (
        <span className="dhp__tree-foot"><span className="pvw__tag">Preview</span> Team {team.length}, kept in this browser</span>
      ) : null}
    </div>
  );
}

/** Where a production's proposal stands, as kept in this browser. */
export function ProposalStanding({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: doc } = usePreviewDoc<ProposalDoc | null>(projectKey(projectId, PROJECT_COLLECTIONS.proposal), null);
  if (state === 'loading') return <small aria-live="polite">Reading…</small>;
  if (state === 'unavailable') return <small role="alert">Not readable in this browser</small>;
  if (doc === null) return <small data-testid="proposal-standing">Not started</small>;
  return <small data-testid="proposal-standing">{doc.sentOn === '' ? 'Draft' : `Sent ${dayLabel(doc.sentOn)}`}</small>;
}
