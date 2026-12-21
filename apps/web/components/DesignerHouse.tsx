/**
 * DESIGNER HOUSE'S OWN SCREENS (preview36 layer 23, "Designer House =
 * Designer Home merged"; drawn as preview36 draws them, 23–24 November 2026):
 * the projects strip above its tabs, the tab row with "Prepare a proposal" at
 * its end (it opens the picker dialog, components/ProposalPicker.tsx), the
 * Projects tab's cards and the Team hierarchy tab's cards.
 *
 * Every production is read from the API (`loadProjects`, every page of the
 * list). A card opens the production's profile, `/projects/<id>`. The team a
 * hierarchy card draws is the production's records on the server, read by
 * `DesignerHouseKept.tsx`; the counts beside it are the parser's and the look
 * reviews' (`/v1/designer-house/hierarchy`).
 *
 * Server components (they read the session cookie).
 */
import Link from 'next/link';

import { hierarchyHref } from '../lib/designer-hierarchy';
import { houseTabs } from '../lib/designer-nav';
import {
  PROJECT_STATUS_LABEL, loadProjects, scenesLine, type Loaded, type ProjectSummary,
} from '../lib/project-profile';
import type { Session } from '../lib/api';
import { apiFetch, readSession } from '../lib/proxy';
import { KeptLead, KeptTeamTree } from './DesignerHouseKept';
import { initials } from './Monogram';
import { ProposalPickerButton } from './ProposalPicker';
import { SectionTabs } from './SectionTabs';
import { hrefFor } from '../lib/entities';

function typeAndHouse(p: ProjectSummary): string {
  return [p.contentLabel, p.houseName].filter((x): x is string => x !== null && x !== '').join(' · ') || 'No type or production house set';
}

/**
 * The production's cover, or its initials where none was uploaded — on the
 * HTML's poster ground for its content type (`posterBG`; Update 5, Prompt
 * 17.6), coloured in app/look.css by `data-type`. `plain` draws the ground
 * alone, as preview36's projects strip does (its `ps-poster` is a colour
 * block with nothing on it).
 */
export function ProjectPoster({ title, cover, size, type = null, plain = false }: { title: string; cover: string | null; size: 'sm' | 'lg'; type?: string | null; plain?: boolean }): React.ReactElement {
  return (
    <span className={`dhp__poster dhp__poster--${size}`} data-type={type ?? undefined}>
      {cover !== null ? <img src={cover} alt="" /> : plain ? null : <span aria-hidden="true">{initials(title)}</span>}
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
        {/* preview36's tab row opens the same picker as the Menu bar's gold pill (Update 5, Prompt 13b). */}
        <ProposalPickerButton variant="button" testid="designer-prepare-proposal" />
      </div>
    </>
  );
}

function ProjectsStrip({ read }: { read: Loaded<ProjectSummary[]> }): React.ReactElement {
  return (
    <section className="dhp__strip" aria-label="Your productions" data-testid="designer-projects-strip">
      <div className="dhp__strip-head">
        <span className="dhp__kicker">Projects</span>
        <span className="dhp__strip-links">
          {/* Production Home was a fifth tab; preview36 draws four, so the production you are in opens from here. */}
          <Link className="dhp__more" href="/dashboard" data-testid="designer-production-home">Production Home</Link>
          <Link className="dhp__more" href="/designer/projects">See all</Link>
        </span>
      </div>
      {!read.ok ? <Unread /> : (
        <ul className="dhp__strip-list">
          {read.value.map((p) => (
            <li key={p.id}>
              <Link className="dhp__strip-card" href={hrefFor('production', p.id)} data-testid="designer-strip-project" data-project={p.id}>
                <ProjectPoster title={p.title} cover={p.coverUrl} size="sm" type={p.contentType} plain />
                {/* One line each in a strip of cards, ending in "…": the whole of each on hover. */}
                <span className="dhp__strip-text"><b title={p.title}>{p.title}</b><small title={typeAndHouse(p)}>{typeAndHouse(p)}</small></span>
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

/** What a card reads about one production's looks: how many, how many approved, how many wait for review. */
export interface LookCount { looks: number; toReview: number; approved: number | null }

/** Each production's looks, as the hierarchy read counts them; null when the read failed. */
export async function lookCounts(session: Session): Promise<Map<string, LookCount> | null> {
  try {
    const r = await apiFetch<{ productions?: { projectId: string; looks: number; toReview: number; approved?: number }[] }>(session, '/v1/designer-house/hierarchy');
    return r.ok && Array.isArray(r.body.productions)
      ? new Map(r.body.productions.map((x) => [x.projectId, { looks: x.looks, toReview: x.toReview, approved: typeof x.approved === 'number' ? x.approved : null }]))
      : null;
  } catch {
    return null;
  }
}

/**
 * The Projects tab: every production as preview36's project card, and then a
 * new one.
 */
export async function HouseProjectCards(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unread />;
  const read = await loadProjects(session);
  if (!read.ok) return <Unread />;
  const looks = await lookCounts(session);
  return (
    <ul className="dhp__cards" data-testid="designer-projects">
      {read.value.map((p) => (
        <li key={p.id}>
          <ProjectCard p={p} looks={looks?.get(p.id) ?? null} />
        </li>
      ))}
      <li>
        <Link className="dhp__card dhp__card--add dhp__card--p36-add" href="/projects/new" data-testid="designer-project-new">
          <b>+ New project</b>
          <small>Production house → project → characters → team</small>
        </Link>
      </li>
    </ul>
  );
}

/**
 * One production as preview36's `projectCard` draws it (design 15272): the
 * poster with its type and title on it; the house and what kind of
 * production it is; then Designer, Characters · scenes and Looks approved.
 * Every figure is read — the team kept for it, the parser's counts, the look
 * reviews — and one that was not read says so.
 *
 * With `actions` (the Projects page: preview36's "Hierarchy" and "Open
 * studio"), the card is an article whose poster and body are its link and
 * whose buttons sit under them — a button is never inside a link. Without,
 * the whole card is the link (Designer House's Projects tab, `acts:false`).
 * `current` marks the production you are in.
 */
export function ProjectCard({ p, looks, testid = 'designer-project-card', actions, current = false }: {
  p: ProjectSummary;
  looks: LookCount | null;
  testid?: string;
  actions?: React.ReactNode;
  current?: boolean;
}): React.ReactElement {
  const kind = [...p.genre, p.status === null ? null : PROJECT_STATUS_LABEL[p.status] ?? p.status].filter((x): x is string => x !== null && x !== '');
  const inner = (
    <>
      <span className="dhp__poster dhp__card-poster" data-type={p.contentType ?? undefined}>
        {p.coverUrl === null ? null : <img src={p.coverUrl} alt="" />}
        <span className="dhp__card-badges">
          {p.contentLabel === null ? null : <span className="dhp__card-badge">{p.contentLabel}</span>}
          {current ? <span className="dhp__card-badge is-current" data-testid="project-current-badge">Current</span> : null}
        </span>
        <b className="dhp__card-title" title={p.title}>{p.title}</b>
      </span>
      <span className="dhp__card-body">
        <span className="dhp__card-meta">{[p.houseName ?? 'No production house set', ...kind].join(' · ')}</span>
        <span className="dhp__card-row"><span>Designer</span><KeptLead projectId={p.id} /></span>
        <span className="dhp__card-row">
          <span>Characters · scenes</span>
          <b data-testid="designer-project-counts">{p.characters ?? '—'} · {p.scenes ?? '—'}</b>
        </span>
        <span className="dhp__card-row">
          <span>Looks approved</span>
          <b data-testid="designer-project-looks">{looks === null || looks.approved === null ? 'Not read' : `${looks.approved}/${looks.looks}`}</b>
        </span>
        <small className="dhp__card-script">{scenesLine(p)}</small>
      </span>
    </>
  );
  if (actions === undefined) {
    return <Link className="dhp__card dhp__card--p36" href={hrefFor('production', p.id)} data-testid={testid} data-project={p.id}>{inner}</Link>;
  }
  return (
    <article className="dhp__card dhp__card--p36 dhp__card--acts" data-testid={testid} data-project={p.id}>
      <Link className="dhp__card-link" href={hrefFor('production', p.id)} data-testid={`${testid}-open`}>{inner}</Link>
      <span className="dhp__card-acts">{actions}</span>
    </article>
  );
}

/**
 * The Team hierarchy tab: for each production, its house, itself and the team
 * kept for it, top-level members with the people who report to them, the
 * team's size, the parser's counts, and "To review" — the looks waiting for
 * review, counted by the API from the look reviews already saved
 * (`/v1/designer-house/hierarchy`, the reviewer portal's rule). A card opens
 * the production's team-hierarchy workspace (components/HierarchyWorkspace.tsx),
 * as preview36's does.
 */
export async function HierarchyCards(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unread />;
  const read = await loadProjects(session);
  if (!read.ok) return <Unread />;
  if (read.value.length === 0) {
    return <p className="prj__empty" data-testid="designer-hierarchy-none">No productions yet. <Link href="/projects/new">Start one</Link> and its team is drawn here.</p>;
  }
  const looks = await lookCounts(session);
  return (
    <>
      <p className="dhp__hint">Open a project’s hierarchy to see the team, scenes &amp; characters, looks and reviews.</p>
      <ul className="dhp__hier" data-testid="designer-hierarchy">
        {read.value.map((p) => (
          <li key={p.id} className="dhp__hier-card" data-testid="designer-hierarchy-card" data-project={p.id}>
            <KeptTeamTree projectId={p.id} title={p.title} houseName={p.houseName} counts={[
              { label: 'Scenes', value: p.scenes ?? '—' },
              { label: 'Characters', value: p.characters ?? 'Not read', testid: 'designer-hierarchy-characters' },
              { label: 'To review', value: looks?.get(p.id)?.toReview ?? 'Not read', testid: 'designer-hierarchy-to-review' },
            ]} />
            <Link className="dhp__go" href={hierarchyHref(p.id)} data-testid="designer-hierarchy-open">Open hierarchy →</Link>
          </li>
        ))}
      </ul>
    </>
  );
}
