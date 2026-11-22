/**
 * ONE PRODUCTION HOUSE'S PROFILE (preview36 layer 20 `houseProfile`, the
 * Production House Directory's profile page): About · Projects · People ·
 * Costume stats, each its own address (`?tab=`).
 *
 * The house's productions and their figures are read from the API
 * (lib/house-profile.ts). What the house has no column for — a description, a
 * contact, a website, its formats — and the producers and costume teams the
 * productions keep are read in the browser (HouseProfileKept.tsx), and say so.
 */
import Link from 'next/link';

import { ProjectPoster } from '../../../components/DesignerHouse';
import { HouseAbout, HousePeople } from '../../../components/HouseProfileKept';
import { initials } from '../../../components/Monogram';
import { PageShell } from '../../../components/PageShell';
import { SectionTabs } from '../../../components/SectionTabs';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { loadHouseProfile, type HouseProduction } from '../../../lib/house-profile';
import { PROJECT_STATUS_LABEL, scenesLine } from '../../../lib/project-profile';
import { readSession } from '../../../lib/proxy';
import { hrefFor } from '../../../lib/entities';

export const dynamic = 'force-dynamic';

const TABS = ['about', 'projects', 'people', 'stats'] as const;
type Tab = (typeof TABS)[number];
const isTab = (t: string | undefined): t is Tab => TABS.some((x) => x === t);

export default async function HouseProfilePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}): Promise<React.ReactElement> {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  const session = await readSession();
  const title = <>Production <em>house</em></>;
  if (session === null) return <PageShell active="houses" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const data = await loadHouseProfile(session, id);
  if (data === 'not-found') {
    return (
      <PageShell active="houses" title={title} crumb="Not found">
        <section className="panel panel--empty" data-testid="house-not-found">
          <div className="panel__eyebrow">NOT FOUND</div>
          <h2 className="panel__headline">No production house here has that address</h2>
          <p><Link href="/houses">Every production house</Link></p>
        </section>
      </PageShell>
    );
  }
  if (data === 'unread') return <PageShell active="houses" title={title} crumb="Could not be read"><ApiUnreachable what="This production house" /></PageShell>;

  const active: Tab = isTab(tab) ? tab : 'about';
  const h = data.house;
  const base = hrefFor('house', h.id);
  const tabs = [
    { key: 'about', label: 'About', href: base },
    { key: 'projects', label: 'Projects', href: `${base}?tab=projects`, count: data.productions === null ? null : data.productions.length },
    { key: 'people', label: 'People', href: `${base}?tab=people` },
    { key: 'stats', label: 'Costume stats', href: `${base}?tab=stats` },
  ];
  return (
    <PageShell active="houses" title={<>{h.name}</>} crumb={h.placeLine} item={h.name}>
      <section className="hpf__hero" data-testid="house-profile" data-house={h.id}>
        <span className="hpf__logo" aria-hidden="true">{initials(h.name)}</span>
        <div className="hpf__hero-text">
          <h2 className="hpf__name">{h.name}{h.retired ? <span className="prj__tag is-quiet">Retired</span> : null}</h2>
          <p className="hpf__place">{h.placeLine}</p>
        </div>
        <div className="hpf__hero-acts">
          {h.retired ? null : <Link className="button button--primary button--sm" href={`/projects/new?house=${h.id}`} data-testid="house-new-project">+ New project</Link>}
        </div>
      </section>
      <SectionTabs tabs={tabs} active={active} label={`${h.name}: parts`} testid="house-tab" variant="profile" />
      {active === 'about' ? <HouseAbout orgId={session.orgId} houseId={h.id} place={h.place} formats={data.formats} /> : null}
      {active === 'projects' ? <Projects houseId={h.id} houseName={h.name} retired={h.retired} productions={data.productions} /> : null}
      {active === 'people' ? (
        data.productions === null ? <p className="prj__note" role="alert">The productions could not be read.</p> : (
          <HousePeople
            productions={data.productions.map((p) => ({ id: p.project.id, title: p.project.title, director: p.project.director }))}
            workshops={data.workshops}
          />
        )
      ) : null}
      {active === 'stats' ? <Stats productions={data.productions} /> : null}
    </PageShell>
  );
}

function Projects({ houseId, houseName, retired, productions }: {
  houseId: string;
  houseName: string;
  retired: boolean;
  productions: HouseProduction[] | null;
}): React.ReactElement {
  if (productions === null) return <p className="prj__note" role="alert">The productions could not be read.</p>;
  return (
    <ul className="dhp__cards" data-testid="house-projects">
      {productions.map(({ project: p }) => (
        <li key={p.id}>
          <Link className="dhp__card" href={hrefFor('production', p.id)} data-testid="house-project" data-project={p.id}>
            <ProjectPoster title={p.title} cover={p.coverUrl} size="lg" type={p.contentType} />
            <span className="dhp__card-body">
              <span className="dhp__tags">
                {p.contentLabel === null ? null : <span className="prj__tag">{p.contentLabel}</span>}
                {p.status === null ? null : <span className="prj__tag is-quiet">{PROJECT_STATUS_LABEL[p.status] ?? p.status}</span>}
              </span>
              <b className="dhp__card-title">{p.title}</b>
              <small>{scenesLine(p)}</small>
            </span>
          </Link>
        </li>
      ))}
      {retired ? null : (
        <li>
          <Link className="dhp__card dhp__card--add" href={`/projects/new?house=${houseId}`} data-testid="house-project-new">
            <b>+ New project with {houseName}</b>
            <small>Only its name is needed to start.</small>
          </Link>
        </li>
      )}
    </ul>
  );
}

function Stats({ productions }: { productions: HouseProduction[] | null }): React.ReactElement {
  if (productions === null) return <p className="prj__note" role="alert">The productions could not be read.</p>;
  if (productions.length === 0) return <p className="prj__empty" data-testid="house-stats-none">No productions with this house yet, so no costume figures.</p>;
  /* A total only where every production's part was read; otherwise it would be a partial sum read as a whole. */
  const allCharacters = productions.every((p) => p.characters !== null);
  const characters = productions.reduce((n, p) => n + (p.characters ?? 0), 0);
  /* A production with no script yet has no scenes to count; one whose scripts could not be read makes the total unknown. */
  const allScenes = productions.every((p) => p.scenes.state !== 'unread');
  const withScript = productions.filter((p) => p.scenes.state === 'ok');
  const scenes = withScript.reduce((n, p) => n + (p.scenes.state === 'ok' ? p.scenes.count : 0), 0);
  return (
    <div className="hpf__stats" data-testid="house-stats">
      <dl className="hpf__kpis">
        <div><dt>Productions</dt><dd data-testid="house-stats-productions">{productions.length}</dd></div>
        <div><dt>Characters</dt><dd data-testid="house-stats-characters">{allCharacters ? characters : 'Not all read'}</dd></div>
        <div>
          <dt>Scenes</dt>
          <dd data-testid="house-stats-scenes">{allScenes ? scenes : 'Not all read'}</dd>
          {allScenes ? <small className="know__hint">in {withScript.length} script{withScript.length === 1 ? '' : 's'}</small> : null}
        </div>
      </dl>
      <div className="table-scroll">
        <table className="prj__table" data-testid="house-stats-table">
          <thead><tr><th>Production</th><th>Characters</th><th>Scenes</th><th>Costume budget planned</th><th>Allocated</th></tr></thead>
          <tbody>
            {productions.map((p) => (
              <tr key={p.project.id} data-testid="house-stats-row" data-project={p.project.id}>
                <td><Link href={hrefFor('production', p.project.id, { view: 'budget' })}>{p.project.title}</Link></td>
                <td>{p.characters === null ? 'Not read' : p.characters}</td>
                <td>{p.scenes.state === 'ok' ? p.scenes.count : p.scenes.state === 'none' ? 'No script read yet' : 'Not read'}</td>
                <td>{p.budget.state === 'ok' ? p.budget.planned : p.budget.state === 'none' ? p.budget.why : 'Not read'}</td>
                <td>{p.budget.state === 'ok' ? p.budget.allocated ?? 'Not set' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="know__hint">Each production&rsquo;s plan is in its own currency, so the budgets are not added together.</p>
    </div>
  );
}
