/**
 * DESIGNER HOUSE'S OWN SCREENS (preview36 layer 23, "Designer House =
 * Designer Home merged"): the projects strip above its tabs, the tab row with
 * "Prepare a proposal" at its end, the Projects tab's cards and the Team
 * hierarchy tab's cards.
 *
 * Every production is read from the API (`loadProjects`, every page of the
 * list). A card opens the production's profile, `/projects/<id>`. The team a
 * hierarchy card draws is kept in this browser and read by
 * `DesignerHouseKept.tsx`; the counts beside it are the parser's.
 *
 * Server components (they read the session cookie).
 */
import Link from 'next/link';

import { houseTabs } from '../lib/designer-nav';
import {
  PROJECT_STATUS_LABEL, loadCharacters, loadProjects, scenesLine, type Loaded, type ProjectSummary,
} from '../lib/project-profile';
import { readSession } from '../lib/proxy';
import { KeptTeamTree, ProposalStanding } from './DesignerHouseKept';
import { initials } from './Monogram';
import { SectionTabs } from './SectionTabs';

function typeAndHouse(p: ProjectSummary): string {
  return [p.contentLabel, p.houseName].filter((x): x is string => x !== null && x !== '').join(' · ') || 'No type or production house set';
}

/** The production's cover, or its initials where none was uploaded. */
export function ProjectPoster({ title, cover, size }: { title: string; cover: string | null; size: 'sm' | 'lg' }): React.ReactElement {
  return (
    <span className={`dhp__poster dhp__poster--${size}`}>
      {cover === null ? <span aria-hidden="true">{initials(title)}</span> : <img src={cover} alt="" />}
    </span>
  );
}

function Unread(): React.ReactElement {
  return <p className="tprof__error" role="alert" data-testid="designer-projects-failed">Your productions could not be read. Nothing here is guessed; reload to try again.</p>;
}

/**
 * The strip and the tab row, shown on every Designer House screen, Production
 * Home included. Null signed out: those pages show their own sign-in panel.
 */
export async function HouseHeader({ active }: { active: string }): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  const read = await loadProjects(session);
  return (
    <>
      <ProjectsStrip read={read} />
      <div className="dhp__tabs">
        <SectionTabs tabs={houseTabs(read.ok ? read.value.length : null)} active={active} label="Designer House" testid="designer-entry" />
        <Link className="button button--primary button--sm dhp__proposal" href="/designer/proposal" data-testid="designer-prepare-proposal">
          Prepare a proposal
        </Link>
      </div>
    </>
  );
}

function ProjectsStrip({ read }: { read: Loaded<ProjectSummary[]> }): React.ReactElement {
  return (
    <section className="dhp__strip" aria-label="Your productions" data-testid="designer-projects-strip">
      <div className="dhp__strip-head">
        <span className="dhp__kicker">Projects</span>
        <Link className="dhp__more" href="/designer/projects">See all</Link>
      </div>
      {!read.ok ? <Unread /> : (
        <ul className="dhp__strip-list">
          {read.value.map((p) => (
            <li key={p.id}>
              <Link className="dhp__strip-card" href={`/projects/${p.id}`} data-testid="designer-strip-project" data-project={p.id}>
                <ProjectPoster title={p.title} cover={p.coverUrl} size="sm" />
                <span className="dhp__strip-text"><b>{p.title}</b><small>{typeAndHouse(p)}</small></span>
              </Link>
            </li>
          ))}
          <li>
            <Link className="dhp__strip-card dhp__strip-card--add" href="/projects/new" data-testid="designer-strip-new">+ New project</Link>
          </li>
        </ul>
      )}
    </section>
  );
}

/** The Projects tab: every production as a card, then a new one. */
export async function HouseProjectCards(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unread />;
  const read = await loadProjects(session);
  if (!read.ok) return <Unread />;
  return (
    <ul className="dhp__cards" data-testid="designer-projects">
      {read.value.map((p) => (
        <li key={p.id}>
          <Link className="dhp__card" href={`/projects/${p.id}`} data-testid="designer-project-card" data-project={p.id}>
            <ProjectPoster title={p.title} cover={p.coverUrl} size="lg" />
            <span className="dhp__card-body">
              <span className="dhp__tags">
                {p.contentLabel === null ? null : <span className="prj__tag">{p.contentLabel}</span>}
                {p.status === null ? null : <span className="prj__tag is-quiet">{PROJECT_STATUS_LABEL[p.status] ?? p.status}</span>}
              </span>
              <b className="dhp__card-title">{p.title}</b>
              <small>{p.houseName ?? 'No production house set'}</small>
              <small>{scenesLine(p)}</small>
            </span>
          </Link>
        </li>
      ))}
      <li>
        <Link className="dhp__card dhp__card--add" href="/projects/new" data-testid="designer-project-new">
          <b>+ New project</b>
          <small>Only its name is needed to start.</small>
        </Link>
      </li>
    </ul>
  );
}

/**
 * "Prepare a proposal" (preview36 `openProposalPicker`, reached from Designer
 * House's tab row and the Menu bar): pick the production, and its Proposal tab
 * opens. Beside each, where its proposal stands, as kept in this browser.
 */
export async function ProposalPicker(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unread />;
  const read = await loadProjects(session);
  if (!read.ok) return <Unread />;
  return (
    <>
      <p className="prj__muted">
        Pick the production. Its proposal is drawn from its characters, team, mood boards, tailors, scenes and budget;
        you choose the sections and add your own words.
      </p>
      <ul className="dhp__cards" data-testid="proposal-picker">
        {read.value.map((p) => (
          <li key={p.id}>
            <Link className="dhp__card dhp__card--pick" href={`/projects/${p.id}/proposal`} data-testid="proposal-pick" data-project={p.id}>
              <span className="dhp__card-body">
                <span className="dhp__tags">{p.contentLabel === null ? null : <span className="prj__tag">{p.contentLabel}</span>}</span>
                <b className="dhp__card-title">{p.title}</b>
                <small>{p.houseName ?? 'No production house set'}</small>
                <ProposalStanding projectId={p.id} />
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link className="dhp__card dhp__card--add" href="/projects/new" data-testid="proposal-new-project">
            <b>+ New project first</b>
            <small>Then prepare its proposal.</small>
          </Link>
        </li>
      </ul>
    </>
  );
}

/**
 * The Team hierarchy tab: for each production, its house, itself and the team
 * kept for it, top-level members with the people who report to them, and the
 * parser's counts. The design's "To review" count is not drawn: nothing here
 * records a look as in review yet.
 */
export async function HierarchyCards(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unread />;
  const read = await loadProjects(session);
  if (!read.ok) return <Unread />;
  if (read.value.length === 0) {
    return <p className="prj__empty" data-testid="designer-hierarchy-none">No productions yet. <Link href="/projects/new">Start one</Link> and its team is drawn here.</p>;
  }
  const characters = new Map(await Promise.all(read.value.map(async (p) => [p.id, await loadCharacters(session, p.id)] as const)));
  return (
    <>
      <p className="prj__muted">Each production&rsquo;s team, by who reports to whom. Open one to see everyone and change it.</p>
      <ul className="dhp__hier" data-testid="designer-hierarchy">
        {read.value.map((p) => {
          const cast = characters.get(p.id);
          return (
            <li key={p.id} className="dhp__hier-card" data-testid="designer-hierarchy-card" data-project={p.id}>
              <KeptTeamTree projectId={p.id} title={p.title} houseName={p.houseName} />
              <dl className="dhp__counts">
                <div><dt>Scenes</dt><dd>{p.scenes ?? '—'}</dd></div>
                <div><dt>Characters</dt><dd data-testid="designer-hierarchy-characters">{cast?.ok === true ? cast.value.length : 'Not read'}</dd></div>
              </dl>
              <Link className="dhp__more" href={`/projects/${p.id}`} data-testid="designer-hierarchy-open">Open the team</Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
