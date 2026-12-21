/**
 * ONE PRODUCTION, AS ITS PRODUCTION HOUSE READS IT (preview36 `renderPH` →
 * `renderPW`, design 15832–15843 and 15632–15740) — preview36 completion,
 * 23 November 2026.
 *
 * The poster, the production's name, its format and house; the designer's
 * proposal to decide (D36); then the design's tabs for a house — Team ·
 * Scenes & Characters · Looks · Review · Script · Chat — each read-only
 * except what a house already did here: decide the proposal, and leave notes
 * on and approve looks (the review desk, PortalLooks).
 *
 * Every figure is read from `/v1/portal/house/…`, which answers only the house
 * the production linked. A tab's count is shown only where one was read; a
 * read that fails says so and never draws as empty. A scene's label is the
 * production's own number or our position, marked "(our count)" in the label
 * itself, so its accessible name carries the mark too.
 *
 * Not drawn, by decision: Budget (what a house may read of the money is not
 * decided; per-scene cost is Parked), costume costs in the scene and character
 * views, "Open in Scene Studio" (a house's token cannot open it), a team
 * member's "Message" and "+ Top menu" (a kept team member is a record, not an
 * account; granting menus is an edit), and the design's assistants per
 * character (nothing records them).
 */
import Link from 'next/link';

import {
  HOUSE_TABS, houseHref, houseTeamTree, portalHeading, portalPlace,
  type HouseBreakdown, type HouseCharacter, type HouseLook, type HouseProductionRead, type HouseScene, type HouseScript,
  type HouseTab, type HouseTeamBranch, type HouseTeamMember,
} from '../lib/house-portal';
import type { Session } from '../lib/api';
import { folio, labelOf, printedLabels } from '../lib/page-labels';
import { apiFetch, readSession } from '../lib/proxy';
import { ProjectPoster } from './DesignerHouse';
import { HeadingWithMark } from './CorrectedMark';
import { DiscussionRoom } from './DiscussionRoom';
import { HierarchyReview, type WorkspaceLook } from './HierarchyLooks';
import { HouseProposal } from './HouseProposal';
import { PageShell } from './PageShell';
import { PortalLooks } from './Portals';
import { ScreenplayFlow } from './ScreenplayText';
import { SectionTabs } from './SectionTabs';
import { ApiUnreachable, NoSession } from './StatePanels';

const TITLE = <>Production house <em>portal</em></>;
const BACK = { name: 'Production house portal', href: '/portal/house' };

type Got<T> = { ok: true; value: T } | { ok: false; status: number };

async function read<T>(session: Session, path: string): Promise<Got<T>> {
  try {
    const r = await apiFetch<T>(session, path);
    return r.ok ? { ok: true, value: r.body } : { ok: false, status: r.status };
  } catch {
    return { ok: false, status: 503 };
  }
}

function Unread({ what }: { what: string }): React.ReactElement {
  return <p className="tprof__error" role="alert" data-testid="house-unread">{what} could not be read. Nothing here is guessed; reload to try again.</p>;
}

function Kpis({ items }: { items: [string, string, number][] }): React.ReactElement {
  return (
    <ul className="ptl__kpis" data-testid="house-kpis">
      {items.map(([key, label, value]) => <li key={key} className="ptl__kpi" data-testid="house-kpi" data-kpi={key}><b>{value}</b><span>{label}</span></li>)}
    </ul>
  );
}

/* ── Team (pwTeam, 15667–15679) ── */

async function TeamTab({ session, projectId, house, title, contentLabel }: {
  session: Session; projectId: string; house: string | null; title: string; contentLabel: string | null;
}): Promise<React.ReactElement> {
  const got = await read<{ members: HouseTeamMember[] }>(session, `/v1/portal/house/${projectId}/team`);
  if (!got.ok) return <Unread what="The team" />;
  const team = got.value.members;
  if (team.length === 0) return <p className="prj__empty" data-testid="house-team-none"><b>No team yet.</b> The costume team has not listed anyone on this production.</p>;
  const node = ({ member: m, under }: HouseTeamBranch): React.ReactElement => (
    <li key={m.id} data-testid="house-team-node" data-member={m.id}>
      <span className="prj__node"><b>{m.name}</b><small>{m.role ?? 'No designation'}</small></span>
      {under.length === 0 ? null : <ul>{under.map(node)}</ul>}
    </li>
  );
  return (
    <div className="phw__two">
      <section className="hws__panel" aria-label="Hierarchy">
        <h3 className="hws__panel-title">Hierarchy</h3>
        {/* The design's tree: the house, the production, then the team by whom each reports to. */}
        <ul className="prj__tree" data-testid="house-team-tree">
          <li><span className="prj__node"><b>{house ?? 'No production house named'}</b><small>Production house</small></span>
            <ul><li><span className="prj__node"><b>{title}</b><small>{contentLabel ?? 'Production'}</small></span>
              <ul>{houseTeamTree(team).map(node)}</ul></li></ul>
          </li>
        </ul>
      </section>
      <section className="hws__panel" aria-label="Team members">
        <h3 className="hws__panel-title">Team members <span className="tprof__pill" data-testid="house-team-count">{team.length}</span></h3>
        <ul className="phw__grid phw__grid--tight">
          {team.map((m) => (
            <li key={m.id} className="phw__card is-static" data-testid="house-team-card" data-member={m.id}>
              <span className="phw__av" aria-hidden="true">{m.name.charAt(0)}</span>
              <b className="phw__title">{m.name}</b>
              <span className="phw__sub">{[m.role, m.department].filter((x): x is string => x !== null).join(' · ') || 'No designation'}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ── Scenes & Characters (pwBreakdown, sceneGrid, charGrid, 15686–15699) ── */

function Chips({ names }: { names: readonly string[] }): React.ReactElement | null {
  if (names.length === 0) return null;
  return <span className="phw__chips">{names.map((n, i) => <span key={`${i}-${n}`} className="phw__chip">{n}</span>)}</span>;
}

function Mini({ items }: { items: [string, number][] }): React.ReactElement {
  return <dl className="phw__mini">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

async function BreakdownTab({ session, projectId, tab }: { session: Session; projectId: string; tab: HouseTab }): Promise<React.ReactElement> {
  const got = await read<HouseBreakdown>(session, `/v1/portal/house/${projectId}/breakdown`);
  if (!got.ok) return <Unread what="The scenes and characters" />;
  const b = got.value;
  const looks = b.characters.reduce((n, c) => n + c.looks, 0);
  const garments = b.characters.reduce((n, c) => n + c.garments, 0);
  return (
    <div className="hws__stack">
      <Kpis items={[['scenes', 'Scenes', b.scenes.length], ['characters', 'Characters', b.characters.length], ['looks', 'Looks', looks], ['garments', 'Garments', garments]]} />
      <section className="hws__panel" aria-label="Scenes">
        <h3 className="hws__panel-title">Scenes</h3>
        {b.scenes.length === 0 ? <p className="prj__muted" data-testid="house-no-scenes">No script has been read for this production yet, so it has no scenes.</p> : (
          <ul className="phw__grid" data-testid="house-scenes">
            {b.scenes.map((s) => (
              <li key={s.key}>
                <Link className="phw__card" href={houseHref(projectId, tab, { scene: s.key })} data-testid="house-scene" data-scene={s.key}>
                  <span className="prj__tag">{s.label}</span>
                  <b className="phw__title"><HeadingWithMark scene={portalHeading(s)} empty="No heading" /></b>
                  <Chips names={s.characters.map((c) => c.name)} />
                  <Mini items={[['Speaking', s.characters.length], ['Looks', s.looks], ['Garments', s.garments]]} />
                  <span className="phw__go">Open scene →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="hws__panel" aria-label="Characters">
        <h3 className="hws__panel-title">Characters</h3>
        {b.characters.length === 0 ? <p className="prj__muted" data-testid="house-no-characters">No characters yet: they come from the script, as it is read.</p> : (
          <ul className="phw__grid" data-testid="house-characters">
            {b.characters.map((c) => (
              <li key={c.id}>
                <Link className="phw__card" href={houseHref(projectId, tab, { character: c.id })} data-testid="house-character" data-character={c.id}>
                  <span className="phw__av" aria-hidden="true">{c.name.charAt(0)}</span>
                  <b className="phw__title">{c.name}</b>
                  <span className="phw__sub">{c.actor ?? 'No actor linked'}</span>
                  <Mini items={[['Scenes', c.scenes], ['Looks', c.looks], ['Garments', c.garments]]} />
                  <span className="phw__go">Open character →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const lookLine = (looks: readonly HouseLook[]): string => looks.map((l) => l.name).join(', ');

/* ── one scene (sceneDetail, 15700–15707) ── */

async function SceneDetail({ session, projectId, sceneKey, tab }: { session: Session; projectId: string; sceneKey: string; tab: HouseTab }): Promise<React.ReactElement> {
  const got = await read<HouseScene>(session, `/v1/portal/house/${projectId}/scenes/${encodeURIComponent(sceneKey)}`);
  if (!got.ok) return got.status === 404 ? <p className="prj__note" role="alert" data-testid="house-scene-gone">This scene is not in the script as it reads now. <Link href={houseHref(projectId, tab)}>See every scene</Link>.</p> : <Unread what="This scene" />;
  const { scene, characters } = got.value;
  const looks = characters.flatMap((c) => c.looks);
  return (
    <div className="hws__stack" data-testid="house-scene-detail" data-scene={scene.key}>
      <p className="phw__crumbs"><Link href={houseHref(projectId, tab)}>{tab === 'script' ? 'Script' : 'Scenes & Characters'}</Link> <span aria-hidden="true">›</span> <b>{scene.label}</b></p>
      <Kpis items={[['speaking', 'Speaking', characters.length], ['looks', 'Looks', looks.length], ['garments', 'Garments', looks.reduce((n, l) => n + l.garments.length, 0)]]} />
      <div className="phw__two">
        <section className="hws__panel" aria-label="Who speaks in this scene">
          <h3 className="hws__panel-title">Who speaks in this scene</h3>
          {characters.length === 0 ? <p className="prj__muted">Nobody speaks in this scene.</p> : (
            <ul className="phw__grid phw__grid--tight">
              {characters.map((c, i) => {
                const inner = (
                  <>
                    <b className="phw__title">{c.name}</b>
                    <span className="phw__sub">{[c.actor ?? 'No actor linked', lookLine(c.looks)].filter((x) => x !== '').join(' · ')}</span>
                    <Chips names={c.looks.flatMap((l) => l.garments)} />
                    <Mini items={[['Looks', c.looks.length], ['Garments', c.looks.reduce((n, l) => n + l.garments.length, 0)]]} />
                  </>
                );
                return (
                  <li key={c.id ?? `cue-${i}-${c.name}`}>
                    {c.id === null ? <div className="phw__card is-static" data-testid="house-scene-character">{inner}</div> : (
                      <Link className="phw__card" href={houseHref(projectId, tab, { character: c.id })} data-testid="house-scene-character" data-character={c.id}>
                        {inner}<span className="phw__go">Open character →</span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="hws__panel" aria-label={`Script, ${scene.label}`}>
          <h3 className="hws__panel-title">Script — {scene.label}</h3>
          {/* Set as a screenplay from the parser's lines (23 Nov 2026); the stored text where there are none. */}
          <ScreenplayFlow
            testId="house-scene-text"
            scenes={[{ key: scene.key, displayNumber: scene.displayNumber ?? null, slug: scene.heading, elements: scene.bodyElements ?? [], body: scene.body, added: scene.key.startsWith('a:') }]}
          />
        </section>
      </div>
    </div>
  );
}

/* ── one character (charDetail, 15708–15718) ── */

async function CharacterDetail({ session, projectId, characterId, tab }: { session: Session; projectId: string; characterId: string; tab: HouseTab }): Promise<React.ReactElement> {
  const got = await read<HouseCharacter>(session, `/v1/portal/house/${projectId}/characters/${encodeURIComponent(characterId)}`);
  if (!got.ok) return got.status === 404 ? <p className="prj__note" role="alert" data-testid="house-character-gone">This character is not in this production. <Link href={houseHref(projectId, tab)}>See every character</Link>.</p> : <Unread what="This character" />;
  const { character, scenes, looks } = got.value;
  const garments = looks.reduce((n, l) => n + l.garments.length, 0);
  const perScene = scenes.map((s) => ({ s, n: s.looks.reduce((m, l) => m + l.garments.length, 0) }));
  const most = Math.max(1, ...perScene.map((x) => x.n));
  return (
    <div className="hws__stack" data-testid="house-character-detail" data-character={character.id}>
      <p className="phw__crumbs"><Link href={houseHref(projectId, tab)}>{tab === 'script' ? 'Script' : 'Scenes & Characters'}</Link> <span aria-hidden="true">›</span> <b>{character.name}</b></p>
      <div className="hws__badges"><span className="prj__tag is-quiet">Cast · {character.actor ?? 'No actor linked'}</span></div>
      <Kpis items={[['scenes', 'Scenes', scenes.length], ['looks', 'Looks', looks.length], ['garments', 'Garments', garments]]} />
      <div className="phw__two">
        <section className="hws__panel" aria-label={`Scenes with ${character.name}`}>
          <h3 className="hws__panel-title">Scenes with {character.name}</h3>
          {scenes.length === 0 ? <p className="prj__muted">{character.name} speaks in no scene of the script as it reads now.</p> : (
            <ul className="phw__grid phw__grid--tight">
              {scenes.map((s) => (
                <li key={s.key}>
                  <Link className="phw__card" href={houseHref(projectId, tab, { scene: s.key })} data-testid="house-character-scene" data-scene={s.key}>
                    <span className="prj__tag">{s.label}</span>
                    <b className="phw__title"><HeadingWithMark scene={portalHeading(s)} empty="No heading" /></b>
                    {s.looks.length === 0 ? null : <span className="phw__sub">{lookLine(s.looks)}</span>}
                    <Mini items={[['Looks', s.looks.length], ['Garments', s.looks.reduce((n, l) => n + l.garments.length, 0)]]} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="hws__panel" aria-label="Garments per scene">
          <h3 className="hws__panel-title">Garments per scene</h3>
          {perScene.length === 0 ? <p className="prj__muted">No scenes to count.</p> : (
            <ul className="phw__bars" data-testid="house-garments-per-scene">
              {perScene.map(({ s, n }) => (
                <li key={s.key} className="phw__bar" data-scene={s.key}>
                  <span className="phw__bar-label">{s.label}</span>
                  <span className="phw__bar-track" aria-hidden="true"><span className="phw__bar-fill" style={{ transform: `scaleX(${n / most})` }} /></span>
                  <span className="phw__bar-value">{n}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="prj__muted">The garments {character.name}&rsquo;s looks name, in each scene a look is for.</p>
        </section>
      </div>
      <section className="hws__panel" aria-label={`All garments, ${character.name}`}>
        <h3 className="hws__panel-title">All garments — {character.name}</h3>
        {garments === 0 ? <p className="prj__muted" data-testid="house-character-no-garments">No look for {character.name} names a garment yet.</p> : (
          <div className="table-scroll">
            <table className="prj__table" data-testid="house-character-garments">
              <thead><tr><th>Garment</th><th>Look</th><th>Scene</th></tr></thead>
              <tbody>
                {looks.flatMap((l) => l.garments.map((g, i) => (
                  <tr key={`${l.costumeId}-${i}`} data-look={l.costumeId}>
                    <td><b>{g}</b></td>
                    <td>{l.name}</td>
                    <td>{l.sceneMissing ? 'A scene no longer in the script' : (l.sceneLabel ?? 'No scene')}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ── Script (pwScript, 15726–15740) ── */

async function ScriptTab({ session, projectId, mode }: { session: Session; projectId: string; mode: 'raw' | 'formatted' }): Promise<React.ReactElement> {
  const got = await read<HouseScript>(session, `/v1/portal/house/${projectId}/script`);
  if (!got.ok) return <Unread what="The script" />;
  const s = got.value;
  if (s.scenes.length === 0) return <p className="prj__empty" data-testid="house-no-script"><b>No script yet.</b> When the costume team reads the script, it appears here.</p>;
  const seg = (
    <div className="hws__chips" role="group" aria-label="Show the script">
      <Link className={`hws__chip${mode === 'raw' ? ' is-on' : ''}`} aria-current={mode === 'raw' ? 'true' : undefined} href={houseHref(projectId, 'script', { mode: 'raw' })} data-testid="house-script-raw">Raw script</Link>
      <Link className={`hws__chip${mode === 'formatted' ? ' is-on' : ''}`} aria-current={mode === 'formatted' ? 'true' : undefined} href={houseHref(projectId, 'script')} data-testid="house-script-formatted">Formatted script</Link>
    </div>
  );
  if (mode === 'raw') {
    /*
     * THE SCRIPT AS IT IS SET ON THE PAGE (23 November 2026). This was each
     * scene's stored text in a <pre> — left-trimmed, so every cue, speech and
     * transition sat at the left margin. Now the parser's lines, at their
     * margins, with a rule where its page turns: the script's printed number
     * there where it prints one, our count, marked, where not.
     */
    const printed = printedLabels(s.scenes.map((x) => ({
      pageStart: x.pageStart ?? null, pageEnd: x.pageEnd ?? null,
      printedPageStart: x.printedPageStart ?? null, printedPageEnd: x.printedPageEnd ?? null,
    })));
    return (
      <div className="hws__stack" data-testid="house-script" data-mode="raw">
        {seg}
        <ScreenplayFlow
          testId="house-script-text"
          pageLabel={(page) => folio(labelOf(page, printed))}
          scenes={s.scenes.map((x) => ({ key: x.key, displayNumber: x.displayNumber ?? null, slug: x.heading, elements: x.bodyElements ?? [], body: x.body, added: x.key.startsWith('a:'), pageStart: x.pageStart ?? null }))}
        />
      </div>
    );
  }
  const most = Math.max(1, ...s.characters.map((c) => c.garments));
  const mostSpeaking = Math.max(1, ...s.scenes.map((x) => x.characters.length));
  return (
    <div className="hws__stack" data-testid="house-script" data-mode="formatted">
      {seg}
      <Kpis items={[['scenes', 'Scenes', s.counts.scenes], ['characters', 'Characters', s.counts.characters], ['garments', 'Garments', s.counts.garments], ['looks', 'Looks', s.counts.looks]]} />
      <div className="phw__two">
        <section className="hws__panel" aria-label="Garments per character">
          <h3 className="hws__panel-title">Garments per character</h3>
          <ul className="phw__bars">
            {s.characters.map((c) => (
              <li key={c.id} className="phw__bar">
                <Link className="phw__bar-label" href={houseHref(projectId, 'script', { character: c.id })}>{c.name}</Link>
                <span className="phw__bar-track" aria-hidden="true"><span className="phw__bar-fill" style={{ transform: `scaleX(${c.garments / most})` }} /></span>
                <span className="phw__bar-value">{c.garments}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="hws__panel" aria-label="Who speaks, per scene">
          <h3 className="hws__panel-title">Speaking per scene</h3>
          <ul className="phw__bars" data-testid="house-speaking-per-scene">
            {s.scenes.map((x) => (
              <li key={x.key} className="phw__bar" data-scene={x.key}>
                <span className="phw__bar-label">{x.label}</span>
                <span className="phw__bar-track" aria-hidden="true"><span className="phw__bar-fill" style={{ transform: `scaleX(${x.characters.length / mostSpeaking})` }} /></span>
                <span className="phw__bar-value">{x.characters.length}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className="hws__panel" aria-label="Scene by scene">
        <h3 className="hws__panel-title">Scene by scene</h3>
        <ul className="phw__grid" data-testid="house-script-scenes">
          {s.scenes.map((x) => (
            <li key={x.key}>
              <Link className="phw__card" href={houseHref(projectId, 'script', { scene: x.key })} data-testid="house-script-scene" data-scene={x.key}>
                <span className="prj__tag">{x.label}</span>
                <b className="phw__title">{x.heading === '' ? 'No heading' : portalPlace(x)}</b>
                {x.body.trim() === '' ? null : <span className="phw__sub">{x.body.trim().slice(0, 140)}{x.body.trim().length > 140 ? '…' : ''}</span>}
                <Chips names={x.characters.map((c) => c.name)} />
                <Mini items={[['Speaking', x.characters.length], ['Garments', x.garments]]} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ── Review (pwReview, 15759–15763): the API's verdict on each look, opened in the house's desk ── */

async function ReviewTab({ session, projectId }: { session: Session; projectId: string }): Promise<React.ReactElement> {
  const got = await read<{ reviews?: (Omit<WorkspaceLook, 'sketch' | 'awaitingNotes'> & { sketch?: WorkspaceLook['sketch']; awaitingNotes?: boolean })[] }>(
    session, `/v1/look-reviews/projects/${projectId}`);
  if (!got.ok || !Array.isArray(got.value.reviews)) return <Unread what="The look reviews" />;
  const looks: WorkspaceLook[] = got.value.reviews.map((l) => ({ ...l, sketch: l.sketch ?? null, awaitingNotes: l.awaitingNotes === true }));
  return <HierarchyReview projectId={projectId} looks={looks} deskHref={`/portal/house/${encodeURIComponent(projectId)}?look=`} />;
}

async function ChatTab({ session, projectId, title }: { session: Session; projectId: string; title: string }): Promise<React.ReactElement> {
  const me = await read<{ userId: string; displayName: string | null; email: string }>(session, '/v1/me');
  if (!me.ok) return <Unread what="Who you are" />;
  // One production's workspace: its other productions are back in the house's portal, not switched from here.
  return <DiscussionRoom projectId={projectId} projectTitle={title} me={{ userId: me.value.userId, name: me.value.displayName ?? me.value.email }} canMakeGroups={false} otherProductions="none" />;
}

export async function HouseWorkspace({ projectId, tab, scene, character, mode, look }: {
  projectId: string; tab: HouseTab; scene: string | null; character: string | null; mode: 'raw' | 'formatted'; look: string | null;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="portal-house" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const head = await read<HouseProductionRead>(session, `/v1/portal/house/${encodeURIComponent(projectId)}`);
  if (!head.ok) {
    return (
      <PageShell active="portal-house" title={TITLE} crumb={head.status === 404 ? 'Not linked' : 'Could not be read'} section={BACK}>
        {head.status === 404 ? (
          <p className="prj__note" role="alert" data-testid="house-portal-unlinked">
            This production has not linked you as its production house. <Link href="/portal/house">See the productions that have</Link>.
          </p>
        ) : <ApiUnreachable what="This production" />}
      </PageShell>
    );
  }
  const { project: p, counts, proposal } = head.value;
  const tabs = HOUSE_TABS.map((t) => ({
    key: t.key, label: t.label, href: houseHref(p.id, t.key),
    count: t.key === 'team' ? counts.team : t.key === 'breakdown' ? counts.scenes : t.key === 'looks' ? counts.looks : t.key === 'review' ? counts.awaitingNotes : null,
  }));
  const label = HOUSE_TABS.find((t) => t.key === tab)?.label ?? 'Team';

  let body: React.ReactNode;
  if (tab === 'team') body = <TeamTab session={session} projectId={p.id} house={p.house} title={p.title} contentLabel={p.contentLabel} />;
  else if ((tab === 'breakdown' || tab === 'script') && scene !== null) body = <SceneDetail session={session} projectId={p.id} sceneKey={scene} tab={tab} />;
  else if ((tab === 'breakdown' || tab === 'script') && character !== null) body = <CharacterDetail session={session} projectId={p.id} characterId={character} tab={tab} />;
  else if (tab === 'breakdown') body = <BreakdownTab session={session} projectId={p.id} tab={tab} />;
  else if (tab === 'script') body = <ScriptTab session={session} projectId={p.id} mode={mode} />;
  else if (tab === 'looks') body = <PortalLooks projectId={p.id} base={`/portal/house/${encodeURIComponent(p.id)}`} lookId={look} />;
  else if (tab === 'review') body = <ReviewTab session={session} projectId={p.id} />;
  else body = <ChatTab session={session} projectId={p.id} title={p.title} />;

  return (
    <PageShell active="portal-house" title={TITLE} crumb={label} section={BACK} item={p.title}>
      <div className="hws" data-testid="house-workspace" data-project={p.id} data-tab={tab}>
        <section className="hws__head">
          <ProjectPoster title={p.title} cover={null} size="lg" type={p.contentType} />
          <div className="hws__title">
            <span className="hws__kicker">{p.house ?? 'Production house portal'}</span>
            <h2 className="hws__name" data-testid="house-title">{p.title}</h2>
            <div className="hws__badges">
              {p.contentLabel === null ? null : <span className="prj__tag">{p.contentLabel}</span>}
              <span className="prj__tag is-quiet">{p.house ?? 'No production house named'}</span>
            </div>
          </div>
          <div className="hws__acts">
            <Link className="button button--ghost button--sm" href={houseHref(p.id, 'chat')} data-testid="house-chat">Chat</Link>
          </div>
        </section>
        <HouseProposal projectId={p.id} status={proposal} />
        <SectionTabs tabs={tabs} active={tab} label={`${p.title}: as its production house`} testid="house-tab" variant="profile" />
        <div className="hws__body" data-testid={`house-body-${tab}`}>{body}</div>
      </div>
    </PageShell>
  );
}
