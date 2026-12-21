'use client';

/**
 * DESIGNER HOUSE'S KEPT PART: the team a hierarchy card draws, read from the
 * production's records on the server (Update 5, Prompt 3), and the designer a
 * project card names (the designer's pages as preview36, 23–24 November 2026).
 * Where each production's proposal stands is the picker's one read now
 * (components/ProposalPicker.tsx, Prompt 13b).
 */
import Link from 'next/link';

import { PROJECT_COLLECTIONS, teamTree, type TeamBranch, type TeamMember } from '../lib/project-preview';
import { useRecord } from '../lib/use-record';
import { hrefFor } from '../lib/entities';
import { FluentIcon } from './FluentIcon';

/** One of a card's figures after Team: its label, the value read, and the test id it is found by. */
export interface HierarchyCount { label: string; value: string | number; testid?: string }

/**
 * preview36's mini tree — 🏛 house, 🎬 production, ✂ designer, and the
 * people under them on one line — drawn from the team kept for the
 * production: its top-level members (whoever reports to nobody here), each
 * with the people who report to them, by id. Then the card's figures, Team
 * first, as preview36 orders them: Team · Scenes · Characters · To review.
 */
export function KeptTeamTree({ projectId, title, houseName, counts }: {
  projectId: string;
  title: string;
  houseName: string | null;
  counts: readonly HierarchyCount[];
}): React.ReactElement {
  const { state, value: team } = useRecord<TeamMember[]>(projectId, PROJECT_COLLECTIONS.team, []);
  return (
    <>
      <div className="dhp__tree" data-testid="designer-hierarchy-tree">
        <span className="dhp__tree-row dhp__tree-row--house"><FluentIcon name="classical-building" size={14} /> {houseName ?? 'No production house set'}</span>
        <span className="dhp__tree-row dhp__tree-row--project"><FluentIcon name="clapper-board" size={14} /> <span className="dhp__tree-name" title={title}>{title}</span></span>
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
                    <span className="dhp__tree-row dhp__tree-row--lead">
                      <FluentIcon name="scissors" size={14} /> <b>{m.name || 'Unnamed'}</b>{m.role === '' ? null : <small> · {m.role}</small>}
                    </span>
                    {under.length === 0 ? null : (
                      <ul className="dhp__tree-row dhp__tree-row--under">
                        {under.map(({ member: r, under: below }) => (
                          <li key={r.id} data-testid="designer-hierarchy-member" data-member={r.id}>
                            {r.name || 'Unnamed'}
                            {below.length === 0 ? null : <small className="dhp__tree-more"> (+{below.length})</small>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
      </div>
      <dl className="dhp__counts">
        <div>
          <dt>Team</dt>
          <dd data-testid="designer-hierarchy-team">{state === 'ready' ? team.length : state === 'loading' ? '…' : 'Not read'}</dd>
        </div>
        {counts.map((c) => (
          <div key={c.label}><dt>{c.label}</dt><dd data-testid={c.testid}>{c.value}</dd></div>
        ))}
      </dl>
    </>
  );
}

/**
 * The lead designer a project card names (preview36's "Designer" row): the
 * team member kept for the production whose role says designer, the one at
 * the top of the team first. Nobody with that role reads "Not set" — the
 * card never names somebody else as the designer.
 */
export function leadDesigner(team: readonly TeamMember[]): TeamMember | null {
  const designers = team.filter((m) => /designer/i.test(m.role) && m.name.trim() !== '');
  const top = new Set(teamTree(team).map((b) => b.member.id));
  return designers.find((m) => top.has(m.id)) ?? designers[0] ?? null;
}

export function KeptLead({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: team } = useRecord<TeamMember[]>(projectId, PROJECT_COLLECTIONS.team, []);
  const lead = state === 'ready' ? leadDesigner(team) : null;
  return (
    <b data-testid="designer-project-designer">
      {state === 'loading' ? '…' : state === 'unavailable' ? 'Not read' : lead === null ? 'Not set' : lead.name}
    </b>
  );
}
