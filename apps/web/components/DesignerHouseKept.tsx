'use client';

/**
 * DESIGNER HOUSE'S KEPT PART: the team a hierarchy card draws, read from the
 * production's records on the server (Update 5, Prompt 3). Where each
 * production's proposal stands is the picker's one read now
 * (components/ProposalPicker.tsx, Prompt 13b).
 */
import Link from 'next/link';

import { PROJECT_COLLECTIONS, teamTree, type TeamBranch, type TeamMember } from '../lib/project-preview';
import { useRecord } from '../lib/use-record';
import { hrefFor } from '../lib/entities';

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
  const { state, value: team } = useRecord<TeamMember[]>(projectId, PROJECT_COLLECTIONS.team, []);
  const person = (m: TeamMember): React.ReactNode => <><b>{m.name || 'Unnamed'}</b>{m.role === '' ? null : <small> · {m.role}</small>}</>;
  return (
    <div className="dhp__tree" data-testid="designer-hierarchy-tree">
      <span className="dhp__tree-row dhp__tree-row--house">{houseName ?? 'No production house set'}</span>
      <span className="dhp__tree-row dhp__tree-row--project">{title}</span>
      {state === 'loading' ? <span className="dhp__tree-note" aria-live="polite">Reading the team…</span>
        : state === 'unavailable' ? <span className="dhp__tree-note" role="alert" data-testid="preview-refused">The production’s team could not be read.</span>
          : team.length === 0 ? (
            <span className="dhp__tree-note" data-testid="designer-hierarchy-empty">
              No team yet. <Link href={hrefFor('production', projectId, { view: 'edit', query: { tab: 'team' } })}>Add the team</Link>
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
        <span className="dhp__tree-foot">Team {team.length}</span>
      ) : null}
    </div>
  );
}
