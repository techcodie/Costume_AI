/**
 * THE TEACHER'S PROJECT VIEW (his `proj()`, "CostumeAI · Projects, Characters
 * & Scene Studio", 2 December 2026), on the production's own rows.
 *
 *   - the head: kind of work, title, house · director, and four figures —
 *     scenes (the parser's count; before a script the team's estimate, said
 *     to be one), characters (the roster), team (members kept, or the size
 *     the brief gave), and the wardrobe target (the budget's own target);
 *   - the characters in it, as his cards;
 *   - what it is overall, from the brief;
 *   - wardrobe budget by character: the budget plan's priced costumes, summed
 *     per character, against the target — unpriced costumes are counted, not
 *     guessed;
 *   - how you will source: the brief's five weights, as shares of the target;
 *   - his timeline, each step done only when the rows say so;
 *   - and, beyond his page, the star cast as planned and the way to every
 *     other tab this production has.
 */
import Link from 'next/link';

import { PC_COLOUR, PC_MIX, inrMinor, lakh, typeLabel } from '../../lib/pc';
import { projectTabs } from '../../lib/project-tabs';
import { hrefFor } from '../../lib/entities';
import { shootDaysText, type ScheduleSummary } from '../../lib/schedule';
import { ConnectedPanel } from '../ConnectedPanel';
import { NextStep } from '../NextStep';
import { RecordVisit } from '../RecordVisit';
import { CharacterCard, type PcCharacter, type PcPlan } from './CharacterCard';
import { OpenSceneStudio } from './PcActions';
import { ProjectPoster } from './ProjectPoster';
import { coverStatus } from '../../lib/project-cover';

export interface PvProject {
  id: string; title: string; status: string | null; director: string | null; contentType: string | null; contentLabel: string | null;
  houseName: string | null; scenes: number | null; scripts: number;
  /** Its poster; null when it has none. */
  coverUrl: string | null;
}
export type PvDetails = Record<string, string | number | boolean | undefined>;
export interface PvStar { id: string; actor: string; character: string; billing?: string }
export interface PvMember { id: string; name: string; role?: string }
export interface PvBudget { targetMinor: number | null; currency: string | null; byCharacter: Map<string, PcPlan> }

const str = (d: PvDetails | null, k: string): string => {
  const v = d?.[k];
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
};

function Donut({ items, center, sub }: { items: [string, number][]; center: string; sub: string }): React.ReactElement {
  const total = items.reduce((a, x) => a + x[1], 0) || 1;
  const r = 62;
  const C = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg viewBox="0 0 170 170" style={{ width: 170, height: 170, flex: 'none' }} role="img" aria-label={`${center} ${sub}`}>
      <circle cx="85" cy="85" r={r} fill="none" stroke="var(--pc-soft2)" strokeWidth="22" />
      {items.map(([name, v], i) => {
        const len = (v / total) * C;
        const el = <circle key={name} cx="85" cy="85" r={r} fill="none" stroke={PC_COLOUR.six[i % 8]} strokeWidth="22"
          strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 85 85)" />;
        off += len;
        return el;
      })}
      <text x="85" y="84" textAnchor="middle" style={{ font: '500 22px var(--pc-fd)', fill: 'var(--pc-ink)' }}>{center}</text>
      <text x="85" y="102" textAnchor="middle" style={{ font: '500 9px var(--pc-fm)', letterSpacing: '.1em', fill: 'var(--pc-mut)' }}>{sub.toUpperCase()}</text>
    </svg>
  );
}

export function ProjectView({ p, details, stars, members, characters, measureTotal, budget, current, currentProjectId, today, schedule = null }: {
  p: PvProject; details: PvDetails | null; stars: PvStar[] | null; members: PvMember[] | null; characters: PcCharacter[] | null;
  measureTotal: number; budget: PvBudget | null; current: boolean; currentProjectId: string; today: string;
  /** The production's schedule (0151): scheduled shoot days against the brief's, and the first scheduled fitting. Null when it could not be read. */
  schedule?: ScheduleSummary | null;
}): React.ReactElement {
  const planned = Number(str(details, 'plannedScenes') || NaN);
  const scenes = p.scenes !== null ? String(p.scenes) : Number.isFinite(planned) ? `~${planned}` : '–';
  const teamSize = members !== null && members.length > 0 ? String(members.length) : str(details, 'teamSize') || '–';
  const target = budget?.targetMinor ?? null;
  const plans = budget?.byCharacter ?? new Map<string, PcPlan>();
  const cover = coverStatus(p.status, current);
  const planOf = (c: PcCharacter): PcPlan | undefined => plans.get(c.normalized.toUpperCase()) ?? plans.get(c.name.toUpperCase());
  const chars = characters ?? [];
  const byChar = chars.map((c): [string, number] => [c.name, planOf(c)?.plannedMinor ?? 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const plannedTotal = byChar.reduce((a, x) => a + x[1], 0);
  const unpriced = [...plans.values()].reduce((a, x) => a + x.unpriced, 0);
  const mix = PC_MIX.map((m) => [m, Number(str(details, m.key) || NaN)] as const);
  const mixSet = mix.every(([, v]) => Number.isFinite(v));
  const mixSum = mixSet ? mix.reduce((a, [, v]) => a + v, 0) || 1 : 1;
  const about = str(details, 'logline');
  const category = str(details, 'category');
  const fitting = str(details, 'firstFitting');
  const shoot = str(details, 'shootStart');
  const briefSet = details !== null && Object.keys(details).length > 0;
  const milestones: [string, boolean, string?][] = [
    ['Brief and team set', briefSet || (members?.length ?? 0) > 0],
    ['Star cast added', (stars?.length ?? 0) > 0 || chars.some((c) => c.actors.length > 0)],
    ['Script uploaded', p.scripts > 0],
    ['Measurements taken', chars.length > 0 && chars.every((c) => c.measured > 5)],
    /* The first fitting on the schedule when there is one, said to be scheduled; else the brief's date, said to be planned. */
    schedule?.firstFitting != null
      ? ['First fitting', schedule.firstFitting.date <= today, `${schedule.firstFitting.date} · scheduled · ${schedule.firstFitting.characterName}`]
      : ['First fitting', fitting !== '' && fitting <= today, fitting === '' ? 'date not set' : `${fitting} · planned`],
    ['Shoot starts', shoot !== '' && shoot <= today, shoot === '' ? 'date not set' : shoot],
  ];
  return (
    <div data-testid="pc-project" data-project={p.id}>
      <div className="pc-row" style={{ marginBottom: 16 }}>
        <Link className="pc-btn pc-a" href="/projects" data-testid="pc-all-projects">← All projects</Link>
        {/* His 4 December page carries the status on the cover below (his frame drops this row's copy of it). */}
      </div>
      <nav className="pc-tabs pc-sm" aria-label="This production" style={{ marginTop: 0, overflowX: 'auto' }}>
        {[{ key: 'overview', label: 'Overview', href: hrefFor('production', p.id) }, ...projectTabs(p.id).filter((t) => t.key !== 'overview')].map((t) => (
          <Link key={t.key} href={t.href} className={`pc-a${t.key === 'overview' ? ' pc-on' : ''}`} aria-current={t.key === 'overview' ? 'page' : undefined}
            style={{ padding: '9px 13px', fontSize: 13, whiteSpace: 'nowrap', color: t.key === 'overview' ? 'var(--pc-ac)' : 'var(--pc-mut)', borderBottom: t.key === 'overview' ? '2px solid var(--pc-ac)' : '2px solid transparent', position: 'relative', top: 2 }}
            data-testid={`project-tab-${t.key}`} data-tab={t.key}>{t.label}</Link>
        ))}
      </nav>
      {/* The guided path's next step for this production (Update 5), as the production's other tabs show it. */}
      <div style={{ margin: '12px 0' }}><NextStep kind="production" id={p.id} /></div>
      <div data-testid="project-body-overview">
      {/* His 4 December head: the poster is the cover, with the kind of work, the status and the title on it;
          a production without a poster gets his plain banded cover. */}
      <div className="pc-card pc-ph pc-cvr" data-testid="pc-project-head">
        <div className={`pc-cov${p.coverUrl === null ? ' pc-nop' : ''}`} data-testid="pc-project-cover" data-has={p.coverUrl === null ? 'no' : 'yes'}>
          {p.coverUrl === null ? null : <img className="pc-cov-img" src={p.coverUrl} alt={`${p.title} — poster`} data-testid="pc-poster-image" />}
          <span className="pc-tg pc-pu" data-testid="pc-project-type">{typeLabel(p.contentType, p.contentLabel) ?? 'Type not chosen'}</span>
          <span className="pc-cst" data-testid="pc-cover-status">
            {cover.active ? <span className="pc-act"><i />{cover.text}</span> : <span className="pc-tg pc-pu">{cover.text}</span>}
          </span>
          <h1 className="pc-ptl">{p.title}</h1>
        </div>
        <ProjectPoster projectId={p.id} title={p.title} coverUrl={p.coverUrl} />
        <div className="pc-hse" data-testid="pc-project-people">
          <div><b>{p.houseName ?? '—'}</b><small>Production house</small></div>
          <div><b>{p.director ?? '—'}</b><small>Director</small></div>
          <div><b>{str(details, 'contactEmail') || '—'}</b><small>Email</small></div>
          <div><b>{str(details, 'contactPhone') || '—'}</b><small>Contact number</small></div>
          <div><b>{str(details, 'contactWhatsapp') || '—'}</b><small>WhatsApp</small></div>
        </div>
        <div className="pc-stats" data-testid="pc-project-stats">
          <div><b data-testid="pc-stat-scenes">{scenes}</b><span>{p.scenes === null && Number.isFinite(planned) ? 'scenes, estimated' : 'scenes'}</span></div>
          {/* The production's people: a name only an earlier reading printed is not one (its card below says so). */}
          <div><b data-testid="pc-stat-characters">{characters === null ? '–' : chars.filter((c) => !c.leftBehind).length}</b><span>characters</span></div>
          <div><b data-testid="pc-stat-team">{teamSize}</b><span>team members</span></div>
          <div><b data-testid="pc-stat-target">{target === null ? '–' : inrMinor(target)}</b><span>wardrobe target</span></div>
        </div>
      </div>
      <div className="pc-two" style={{ marginTop: 16 }}>
        <div>
          <div className="pc-card">
            <div className="pc-lab">Characters in this project</div>
            <div className="pc-cg4">
              {characters === null ? <span className="pc-mut">The characters could not be read just now.</span>
                : chars.length === 0 ? <span className="pc-mut" data-testid="pc-project-no-characters">No characters yet. They come from the script, once it is in Scene Studio.</span>
                  : chars.map((c) => <CharacterCard key={c.id} c={c} plan={budget === null ? null : planOf(c) ?? { plannedMinor: 0, costumes: 0, unpriced: 0, standing: '' }} measureTotal={measureTotal} currentProjectId={currentProjectId} />)}
            </div>
          </div>

          {about !== '' || category !== '' ? (
            <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-project-about">
              <div className="pc-lab">Overall{category === '' ? '' : ` · ${category}`}</div>
              {about === '' ? null : <p style={{ margin: '8px 0 0', fontSize: 14, whiteSpace: 'pre-wrap' }}>{about}</p>}
            </div>
          ) : null}

          <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-project-budget">
            <div className="pc-lab">Wardrobe budget by character</div>
            {budget === null ? <p className="pc-mut" style={{ fontSize: 13, margin: '10px 0 0' }}>The budget could not be read just now.</p>
              : byChar.length === 0 ? (
                <p className="pc-mut" style={{ fontSize: 13, margin: '10px 0 0' }}>
                  No character budgets yet. They come from the costumes priced in <Link href={`/budget?project=${p.id}`} className="pc-a" style={{ textDecoration: 'underline' }}>Budgeting</Link>.
                  {unpriced > 0 ? ` ${unpriced} costume${unpriced === 1 ? ' is' : 's are'} not priced yet.` : ''}
                </p>
              ) : (
                <div className="pc-row" style={{ gap: 24, marginTop: 12, flexWrap: 'nowrap' }}>
                  <Donut items={byChar} center={lakh(plannedTotal / 100)} sub="planned" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {byChar.map(([name, v], i) => (
                      <div key={name} className="pc-lr2" data-testid="pc-budget-row"><i style={{ background: PC_COLOUR.six[i % 8] }} /><span>{name}</span>
                        <div className="pc-bar" style={{ width: '34%' }}><i style={{ width: `${(v / (byChar[0]?.[1] ?? 1)) * 100}%`, background: PC_COLOUR.six[i % 8] }} /></div>
                        <b className="pc-mono">{inrMinor(v)}</b></div>
                    ))}
                    <div className="pc-mono pc-mut" style={{ fontSize: 11.5, marginTop: 8 }} data-testid="pc-budget-line">
                      {target === null
                        ? `${inrMinor(plannedTotal)} planned. No wardrobe target set yet.`
                        : `${inrMinor(plannedTotal)} planned of the ${inrMinor(target)} wardrobe target (${target > 0 ? Math.round((plannedTotal / target) * 100) : 0}%). Left to plan: ${inrMinor(Math.max(0, target - plannedTotal))}.`}
                      {unpriced > 0 ? ` ${unpriced} costume${unpriced === 1 ? '' : 's'} not priced yet.` : ''}
                    </div>
                  </div>
                </div>
              )}
          </div>

          <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-project-mix">
            <div className="pc-lab">How you will source</div>
            {!mixSet ? <p className="pc-mut" style={{ fontSize: 13, margin: '10px 0 0' }}>Not chosen yet.</p> : <>
              <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', margin: '12px 0 10px' }}>
                {mix.map(([m, v]) => <i key={m.key} style={{ width: `${(v / mixSum) * 100}%`, background: m.colour }} />)}
              </div>
              <div className="pc-pills pc-mono" style={{ fontSize: 12 }}>
                {mix.map(([m, v]) => <span key={m.key}><span style={{ color: m.colour }}>●</span> {m.label} {Math.round((v / mixSum) * 100)}%{target === null ? '' : ` · ${inrMinor((target * v) / mixSum)}`}</span>)}
              </div>
            </>}
          </div>

          {stars !== null && stars.length > 0 ? (
            <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-project-stars">
              <div className="pc-lab">Star cast, as planned</div>
              <p className="pc-mut" style={{ fontSize: 12.5, margin: '6px 0 10px' }}>Kept from the brief. A character’s profile comes from the script; link the actor on it.</p>
              <div className="pc-lst">{stars.map((s) => <div key={s.id} className="pc-li" data-testid="pc-project-star"><span><b>{s.actor}</b> <span className="pc-mut">plays {s.character}{s.billing === undefined || s.billing === '' ? '' : ` · ${s.billing}`}</span></span></div>)}</div>
            </div>
          ) : null}
        </div>

        <div className="pc-card" data-testid="pc-project-timeline">
          <div className="pc-lab" style={{ marginBottom: 10 }}>Timeline</div>
          <div className="pc-tl2">
            {milestones.map(([label, done, when]) => (
              <div key={label} className={done ? 'pc-d' : ''} data-testid="pc-milestone" data-done={done ? 'true' : 'false'}>
                <b style={{ fontWeight: 500 }}>{label}</b>
                {when === undefined ? null : <small className="pc-mut pc-mono" style={{ display: 'block' }}>{when}</small>}
              </div>
            ))}
          </div>
          {schedule === null ? null : (
            <p className="pc-mut pc-mono" style={{ fontSize: 12, margin: '8px 0' }} data-testid="pc-project-shoot-days">
              {current ? <Link href="/schedules" className="pc-a" style={{ textDecoration: 'underline' }}>{shootDaysText(schedule)}</Link> : shootDaysText(schedule)}
            </p>
          )}
          <OpenSceneStudio projectId={p.id} current={current} />
          <Link className="pc-btn pc-a" href={hrefFor('production', p.id, { view: 'brief' })} style={{ marginTop: 8, width: '100%', display: 'block' }} data-testid="pc-edit-brief">Edit the brief</Link>
          {/* What this production is connected to (Update 5, Prompt 15b), and it joins your Recent items. */}
          <div style={{ marginTop: 16 }}><ConnectedPanel kind="production" id={p.id} /></div>
          <RecordVisit kind="production" id={p.id} />
        </div>
      </div>
      </div>
    </div>
  );
}
