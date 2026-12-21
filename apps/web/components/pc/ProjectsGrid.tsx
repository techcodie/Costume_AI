/**
 * THE TEACHER'S PROJECTS TAB ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): "What are you working on today?" — his sixteen
 * kinds of work, each opening the new-project wizard with it chosen — then a
 * card per production and his dashed "+ New project".
 *
 * Every figure on a card is the production's own:
 *   - scenes: the parser's count of the script; with no script, the team's
 *     estimate, said to be one; with neither, "no script yet" — never 0;
 *   - characters: the parsed roster's rows;
 *   - the wardrobe target: the budget's target (the rate card's allocation,
 *     or the production's own target before one), or "no target yet".
 * "Active · ongoing" marks the production the session is in, which is the one
 * every other screen shows.
 */
import Link from 'next/link';

import { PROJECT_STATUS_LABEL } from '../../lib/project-status';
import { PC_TYPES, activeLabel, inrMinor, typeLabel } from '../../lib/pc';
import { hrefFor } from '../../lib/entities';

export interface PcProject {
  id: string; title: string; status: string | null; contentType: string | null; contentLabel: string | null;
  houseName: string | null; scenes: number | null; plannedScenes: number | null; characters: number;
  /** The production's poster (Production setup, or "Add a poster" on its page); null when it has none. */
  coverUrl?: string | null;
}
/** From GET /v1/budget/workspaces: null when the production's budget could not be read. */
export interface PcTarget { targetMinor: number | null; currency: string | null }

function scenesText(p: PcProject): string {
  if (p.scenes !== null) return `${p.scenes} scene${p.scenes === 1 ? '' : 's'}`;
  if (p.plannedScenes !== null) return `~${p.plannedScenes} scenes, estimated`;
  return 'no script yet';
}

function targetText(t: PcTarget | null | undefined): string | null {
  if (t === null || t === undefined) return null;
  if (t.targetMinor === null) return 'no target yet';
  return t.currency === null || t.currency === 'INR' ? inrMinor(t.targetMinor) : `${t.currency} ${(t.targetMinor / 100).toLocaleString('en-IN')}`;
}

export function TypeRow(): React.ReactElement {
  return (
    <div className="pc-trow" data-testid="pc-type-row">
      <div className="pc-lab" style={{ marginBottom: 10 }}>What are you working on today?</div>
      <div className="pc-tgrid">
        {PC_TYPES.map((t) => (
          <Link key={t.key} className="pc-tcard pc-a" href={`/projects/new?type=${t.key}`} data-testid="pc-type" data-type={t.key}>
            <span aria-hidden="true">{t.icon}</span><b>{t.label}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ProjectsGrid({ projects, targets, currentId }: {
  projects: PcProject[]; targets: Map<string, PcTarget | null>; currentId: string;
}): React.ReactElement {
  return (
    <div className="pc-grid" data-testid="project-cards">
      {projects.map((p) => {
        const target = targetText(targets.get(p.id));
        return (
          <Link key={p.id} className={`pc-pc pc-a${p.coverUrl ? ' pc-has-poster' : ''}`} href={hrefFor('production', p.id)} data-testid="project-card" data-project={p.id}>
            {/* His 4 December band of the poster across the top; a production without one keeps his card exactly — no stand-in art. */}
            {p.coverUrl ? <i className="pc-pcv" style={{ backgroundImage: `url(${p.coverUrl})` }} aria-hidden="true" data-testid="project-card-poster" /> : null}
            <div className="pc-row">
              <span className="pc-tg pc-pu" data-testid="project-card-type">{typeLabel(p.contentType, p.contentLabel) ?? 'Type not chosen'}</span>
              <span className="pc-sp" />
              {p.id === currentId
                /* His "Active · ongoing", with the production's own status where one is set. */
                ? <span className="pc-act" data-testid="project-card-active"><i />{activeLabel(p.status)}</span>
                : <span className="pc-mono pc-mut" style={{ fontSize: 11 }} data-testid="project-card-status">
                    {p.status === null ? 'No status yet' : PROJECT_STATUS_LABEL[p.status] ?? p.status}</span>}
            </div>
            <h3 className="pc-pc-title" title={p.title}>{p.title}</h3>
            <div className="pc-mut" style={{ fontSize: 12.5 }}>{p.houseName ?? 'No production house yet'}</div>
            <div className="pc-mono pc-mut" style={{ fontSize: 12, marginTop: 'auto' }} data-testid="project-card-figures">
              {scenesText(p)} · {p.characters} character{p.characters === 1 ? '' : 's'}{target === null ? '' : ` · ${target}`}
            </div>
          </Link>
        );
      })}
      <Link className="pc-pc pc-add pc-a" href="/projects/new" data-testid="projects-new">
        <div style={{ textAlign: 'center' }}><div style={{ font: '500 40px var(--pc-fd)' }} aria-hidden="true">+</div>New project</div>
      </Link>
    </div>
  );
}
