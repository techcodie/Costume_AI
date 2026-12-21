'use client';

/**
 * THE PORTALS (Update 5, Prompt 8): the production house's list (`renderPH`), the
 * cast's (`renderCast`, `castScene`), the reviewer's ("Projects awaiting your
 * notes"), a production's looks for anyone on it, and the cast member's own
 * space (`renderCastGallery`, `renderCastMeasure`, `renderCastMood`).
 *
 * Every count comes from the server (`/v1/portal/…`); a read that fails says
 * so and is never drawn as empty. A scene is addressed by its derived key,
 * and its label is the production's own number or, where the script prints
 * none, our count marked "(our count)".
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import type { BodyElement } from '../lib/api';
import { uploadFile } from '../lib/files';
import { STATUS_LABEL, type LookStatus } from '../lib/look-reviews';
import type { LookSketchFacts } from '../lib/look-sketch';
import { Review, useLookReviews } from './LookReviewDesk';
import { LookSketch } from './LookSketch';
import { ScreenplayFlow } from './ScreenplayText';
import { HeadingWithMark } from './CorrectedMark';
import { portalHeading } from '../lib/house-portal';
import type { HeadingCorrection } from '../lib/heading-correction';
import { ServerImage } from './ServerMedia';

type Read<T> = { data: T | null; error: string | null; status: number | null; reload: () => Promise<void> };

function usePortal<T>(path: string): Read<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);
  const reload = useCallback(async () => {
    try {
      const r = await fetch(`/api/portal${path}`, { cache: 'no-store' });
      const b = await r.json().catch(() => ({})) as T & { error?: string };
      setStatus(r.status);
      if (!r.ok) { setError(b.error ?? `The studio answered ${r.status}.`); return; }
      setData(b); setError(null);
    } catch { setStatus(null); setError('The studio could not be reached.'); }
  }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, status, reload };
}

async function send(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const b = await r.json().catch(() => ({})) as Record<string, unknown>;
    return { ok: r.ok, body: r.ok ? b : { error: typeof b['error'] === 'string' ? b['error'] : `The studio answered ${r.status}.` } };
  } catch { return { ok: false, body: { error: 'The studio could not be reached.' } }; }
}
const errorOf = (b: Record<string, unknown>): string => (typeof b['error'] === 'string' ? b['error'] : 'Something went wrong.');

function Unread({ what, error }: { what: string; error: string }): React.ReactElement {
  return <p className="prj__note" role="alert" data-testid="portal-unread">{what} could not be read: {error}</p>;
}
/*
 * The cast portal answers 404 for a production that does not exist AND for one that has not cast you — it does not
 * say which, so a production's existence is not told to somebody outside it. "Production not found" read as though
 * the studio had lost it, to a designer opening the cast's view of their own production.
 */
export function NotCast(): React.ReactElement {
  return (
    <p className="prj__note" role="alert" data-testid="portal-not-cast">
      You are not in this production&rsquo;s cast, or there is no production at this address. This view shows a cast
      member the productions whose costume team has cast them; <Link href="/portal/cast">yours are listed here</Link>.
    </p>
  );
}
const Reading = (): React.ReactElement => <p className="know__hint" aria-busy="true">Reading…</p>;

function Kpis({ items }: { items: [string, string, string][] }): React.ReactElement {
  return (
    <ul className="ptl__kpis" data-testid="portal-kpis">
      {items.map(([key, label, value]) => <li key={key} className="ptl__kpi" data-testid="portal-kpi" data-kpi={key}><b>{value}</b><span>{label}</span></li>)}
    </ul>
  );
}

/* ── the production house ── */

/* `contentLabel` is the production's content type as its own vocabulary names it (`content_types.label`); none set reads "Production". */
interface HouseRead { kpis: { productions: number; characters: number; looksApproved: number; looks: number; openNotes: number }; productions: { id: string; title: string; contentType: string | null; contentLabel: string | null; house: string | null; proposal: string | null }[] }

export function HousePortal(): React.ReactElement {
  const { data, error } = usePortal<HouseRead>('/house');
  const [house, setHouse] = useState<string>('');
  if (error !== null) return <Unread what="Your productions" error={error} />;
  if (data === null) return <Reading />;
  const houses = [...new Set(data.productions.map((p) => p.house ?? '').filter((h) => h !== ''))];
  const shown = data.productions.filter((p) => house === '' || p.house === house);
  return (
    <div className="ptl" data-testid="portal-house">
      {houses.length > 1 ? (
        <label className="gig__field"><span>House</span>
          <select className="phx__input" value={house} onChange={(e) => setHouse(e.target.value)} data-testid="portal-house-select">
            <option value="">All houses</option>
            {houses.map((h) => <option key={h} value={h}>{h}</option>)}
          </select></label>
      ) : null}
      <Kpis items={[
        ['productions', 'Productions', String(data.kpis.productions)],
        ['characters', 'Characters', String(data.kpis.characters)],
        ['approved', 'Looks approved', `${data.kpis.looksApproved} of ${data.kpis.looks}`],
        ['notes', 'Open notes', String(data.kpis.openNotes)],
      ]} />
      {shown.length === 0 ? <p className="know__hint" data-testid="portal-none">No production has linked you as its production house yet.</p> : (
        <ul className="ptl__posters">
          {shown.map((p) => (
            <li key={p.id}>
              <Link className="ptl__poster" href={`/portal/house/${encodeURIComponent(p.id)}`} data-testid="portal-production" data-project={p.id}>
                <small data-testid="portal-production-type">{p.contentLabel ?? 'Production'}</small>
                <b>{p.title}</b>
                {p.proposal === null ? null : <span className="ptl__chip">Proposal: {p.proposal}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* One production, as its house reads it, is components/HouseWorkspace.tsx (preview36 completion). */

/* ── a production's looks, for anyone on it ── */

export function PortalLooks({ projectId, base, lookId }: { projectId: string; base: string; lookId?: string | null }): React.ReactElement {
  const { read, error, reload } = useLookReviews(projectId);
  const [chosen, setChosen] = useState<string | null>(lookId ?? null);
  if (error !== null) return <Unread what="The looks" error={error} />;
  if (read === null) return <Reading />;
  const look = read.reviews.find((r) => r.costumeId === chosen);
  const characters = [...new Set(read.reviews.map((r) => r.characterName))];
  return (
    <div className="lrv" data-testid="portal-looks">
      <div className="lrv__wrap">
        <section className="iws__panel" aria-label="Looks">
          <h3 className="iws__title">Looks · {read.title}</h3>
          {read.reviews.length === 0 ? <p className="know__hint" data-testid="portal-no-looks">The costume team has not designed a look yet.</p> : characters.map((c) => (
            <div key={c}>
              <h4 className="lrv__rounds-title">{c}</h4>
              <ul className="lrv__list">
                {read.reviews.filter((r) => r.characterName === c).map((r) => (
                  <li key={r.costumeId}>
                    <Link
                      className={`lrv__item${r.costumeId === chosen ? ' is-on' : ''}`}
                      aria-current={r.costumeId === chosen ? 'true' : undefined}
                      href={`${base}?look=${encodeURIComponent(r.costumeId)}`}
                      onClick={() => setChosen(r.costumeId)}
                      data-testid="lrv-look"
                      data-look={r.costumeId}
                    >
                      <b>{r.name}</b>
                      <span className={`lrv__status is-${r.status}`} data-testid="lrv-look-status">{STATUS_LABEL[r.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section className="iws__panel" aria-label="Review">
          {look === undefined ? <p className="know__hint">Choose a look to review it.</p>
            : <Review key={look.costumeId} look={{ id: look.costumeId, name: look.name }} character={{ name: look.characterName, actor: null }} director={read.director} review={look} read={read} reload={reload} projectId={projectId} />}
        </section>
      </div>
    </div>
  );
}

/* ── the cast ── */

interface CastRead { kpis: { productions: number; scenes: number; costumeChanges: number; approved: number }; productions: { id: string; title: string; contentType: string | null; contentLabel: string | null; plays: { id: string; name: string }[]; scenes: number; costumeChanges: number; approved: number; designer: string | null }[] }

export function CastPortal(): React.ReactElement {
  const { data, error } = usePortal<CastRead>('/cast');
  if (error !== null) return <Unread what="Your projects" error={error} />;
  if (data === null) return <Reading />;
  return (
    <div className="ptl" data-testid="portal-cast">
      <Kpis items={[
        ['productions', 'Productions', String(data.kpis.productions)],
        ['scenes', 'Scenes', String(data.kpis.scenes)],
        ['changes', 'Costume changes', String(data.kpis.costumeChanges)],
        ['approved', 'Approved', `${data.kpis.approved} of ${data.kpis.costumeChanges}`],
      ]} />
      {data.productions.length === 0 ? <p className="know__hint" data-testid="portal-none">No production has cast you yet. When the costume team invites you as a character, it appears here.</p> : (
        <ul className="ptl__posters">
          {data.productions.map((p) => (
            <li key={p.id}>
              <Link className="ptl__poster" href={`/portal/cast/${encodeURIComponent(p.id)}`} data-testid="portal-production" data-project={p.id}>
                <small data-testid="portal-production-type">{p.contentLabel ?? 'Production'}</small>
                <b>{p.title}</b>
                <span>You play {p.plays.map((x) => x.name).join(', ')}</span>
                <span data-testid="portal-production-counts">{p.scenes} {p.scenes === 1 ? 'scene' : 'scenes'} · {p.costumeChanges} costume {p.costumeChanges === 1 ? 'change' : 'changes'} · {p.approved} approved</span>
                {p.designer === null ? null : <span>Designer: {p.designer}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface CastProjectRead { title: string; plays: { id: string; name: string }[]; scenes: { key: string; label: string; heading: string; headingCorrection?: HeadingCorrection | null }[]; coStars: { id: string; name: string }[]; sizeChart: { id: string; values: Record<string, string>; sharedAt: string | null } | null }

export const MEAS_FIELDS: [string, string][] = [['height', 'Height'], ['chest', 'Chest (in)'], ['waist', 'Waist (in)'], ['hip', 'Hip (in)'], ['shoulder', 'Shoulder (in)'], ['sleeve', 'Sleeve (in)'], ['inseam', 'Inseam (in)'], ['neck', 'Neck (in)'], ['shirt', 'Shirt size'], ['trouser', 'Trouser size'], ['shoe', 'Shoe (UK)'], ['notes', 'Fitting notes']];

export function CastProject({ projectId }: { projectId: string }): React.ReactElement {
  const { data, error, status } = usePortal<CastProjectRead>(`/cast/${encodeURIComponent(projectId)}`);
  const [tab, setTab] = useState<'scenes' | 'size' | 'costars'>('scenes');
  if (error !== null) return status === 404 ? <NotCast /> : <Unread what="This production" error={error} />;
  if (data === null) return <Reading />;
  const tabs: [typeof tab, string][] = [['scenes', 'Scenes'], ['size', 'My size chart'], ['costars', 'Co-stars']];
  return (
    <div className="ptl" data-testid="portal-cast-project">
      <p className="know__hint">You play {data.plays.map((p) => p.name).join(', ')} in {data.title}.</p>
      <div className="ask__chips" role="tablist">
        {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`ask__chip${tab === k ? ' is-on' : ''}`} onClick={() => setTab(k)} data-testid="portal-tab" data-tab={k}>{label}</button>)}
      </div>
      {tab === 'scenes' ? (data.scenes.length === 0 ? <p className="know__hint" data-testid="portal-no-scenes">None of your characters is in a scene of the script the team has read yet.</p> : (
        <ul className="lrv__list" data-testid="portal-scenes">
          {data.scenes.map((s) => (
            <li key={s.key}>
              <Link className="lrv__item" href={`/portal/cast/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(s.key)}`} data-testid="portal-scene" data-scene={s.key}>
                <b>{s.label}</b><small><HeadingWithMark scene={portalHeading(s)} empty="" /></small>
              </Link>
            </li>
          ))}
        </ul>
      )) : tab === 'size' ? (data.sizeChart === null ? (
        <p className="know__hint" data-testid="portal-no-chart">You have no size chart for this production yet. <Link href="/me/measurements">Make one in My measurements</Link>.</p>
      ) : (
        <div data-testid="portal-chart">
          <dl className="ptl__chart">
            {MEAS_FIELDS.filter(([k]) => (data.sizeChart?.values[k] ?? '') !== '').map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{data.sizeChart?.values[k]}</dd></div>)}
          </dl>
          <p className="know__hint">{data.sizeChart.sharedAt === null ? 'Not shared with the costume team yet.' : `Shared with the costume team ${new Date(data.sizeChart.sharedAt).toLocaleDateString('en-IN')}.`} <Link href="/me/measurements">Edit it in My measurements</Link>.</p>
        </div>
      )) : (data.coStars.length === 0 ? <p className="know__hint">Nobody else shares a scene with your characters yet.</p> : (
        <ul className="lrv__list" data-testid="portal-costars">
          {data.coStars.map((c) => <li key={c.id} className="lrv__item" data-testid="portal-costar"><b>{c.name}</b></li>)}
        </ul>
      ))}
    </div>
  );
}

interface SceneLook {
  costumeId: string; characterId: string; name: string; pictureFileId: string; status: LookStatus;
  /** What the look's sketch is drawn from while it has no picture (Update 5, Prompt 13h). */
  sketch?: LookSketchFacts;
}
interface CastSceneRead {
  /** `displayNumber` and `bodyElements` since 23 Nov 2026: what the page sets the text from. */
  scene: { key: string; label: string; heading: string; headingCorrection?: HeadingCorrection | null; body: string; displayNumber?: string | null; bodyElements?: BodyElement[] };
  mine: SceneLook[];
  coStars: (SceneLook & { character: string })[];
}
/** castScene's timeline words: a look waiting is Suggested, one with notes is Reviewed. */
const TIMELINE: Record<LookStatus, string> = { waiting: 'Suggested', changes: 'Reviewed', approved: 'Approved' };

export function CastScene({ projectId, sceneKey }: { projectId: string; sceneKey: string }): React.ReactElement {
  // A 404 here is also a scene of your production that is not yours ("scene not found"), so it keeps the plain words.
  const { data, error } = usePortal<CastSceneRead>(`/cast/${encodeURIComponent(projectId)}/scenes/${encodeURIComponent(sceneKey)}`);
  if (error !== null) return <Unread what="This scene" error={error} />;
  if (data === null) return <Reading />;
  const look = (l: SceneLook, who?: string) => (
    <li key={l.costumeId} className="ptl__look" data-testid="portal-scene-look" data-look={l.costumeId}>
      {/* D43: no picture yet, so the HTML's sketch, from the look's own colours, labelled as a sketch. */}
      {l.pictureFileId !== '' ? <ServerImage fileId={l.pictureFileId} alt={`${l.name}${who === undefined ? '' : `, ${who}`}`} className="ptl__pic" />
        : l.sketch === undefined ? <span className="ptl__nopic">No picture yet</span>
          : <LookSketch name={l.name} sketch={l.sketch} size="sm" />}
      <b>{l.name}</b>{who === undefined ? null : <small>{who}</small>}
      <span className={`lrv__status is-${l.status}`} data-testid="portal-look-status">{TIMELINE[l.status]}</span>
      <Link href={`/portal/looks/${encodeURIComponent(projectId)}?look=${encodeURIComponent(l.costumeId)}`} className="room__link">Open the review</Link>
    </li>
  );
  return (
    <div className="ptl" data-testid="portal-cast-scene" data-scene={data.scene.key}>
      <h3 className="iws__title">{data.scene.label} · <HeadingWithMark scene={portalHeading(data.scene)} empty="" /></h3>
      {/* Set as a screenplay from the parser's lines (23 Nov 2026); the stored text where there are none. */}
      <ScreenplayFlow
        testId="portal-scene-text"
        headings={false}
        scenes={[{ key: data.scene.key, displayNumber: data.scene.displayNumber ?? null, slug: data.scene.heading, elements: data.scene.bodyElements ?? [], body: data.scene.body }]}
      />
      <h4 className="lrv__rounds-title">Your looks</h4>
      {data.mine.length === 0 ? <p className="know__hint">The costume team has not designed a look for you here yet.</p> : <ul className="ptl__looks">{data.mine.map((l) => look(l))}</ul>}
      <h4 className="lrv__rounds-title">Co-stars&rsquo; looks</h4>
      {data.coStars.length === 0 ? <p className="know__hint">No co-star&rsquo;s look is designed for this scene yet.</p> : <ul className="ptl__looks">{data.coStars.map((l) => look(l, l.character))}</ul>}
    </div>
  );
}

/* ── reviewers ── */

export function ReviewsPortal(): React.ReactElement {
  const { data, error } = usePortal<{ productions: { id: string; title: string; role: string; awaiting: number; looks: number }[] }>('/reviews');
  if (error !== null) return <Unread what="Your productions" error={error} />;
  if (data === null) return <Reading />;
  return (
    <div className="ptl" data-testid="portal-reviews">
      {data.productions.length === 0 ? <p className="know__hint" data-testid="portal-none">No production has invited you to review its looks yet.</p> : (
        <ul className="ptl__posters">
          {data.productions.map((p) => (
            <li key={p.id}>
              <Link className="ptl__poster" href={`/portal/looks/${encodeURIComponent(p.id)}`} data-testid="portal-production" data-project={p.id}>
                <small>{p.role}</small>
                <b>{p.title}</b>
                <span data-testid="portal-awaiting">{p.awaiting} of {p.looks} {p.looks === 1 ? 'look' : 'looks'} awaiting notes</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── the cast member's own space ── */

interface MeasureSet { id: string; kind: 'master' | 'project' | 'custom'; projectId: string | null; name: string; values: Record<string, string>; sharedAt: string | null }

export function MyMeasurements(): React.ReactElement {
  const { data, error, reload } = usePortal<{ sets: MeasureSet[]; productions: { id: string; title: string }[] }>('/me/measurements');
  const [problem, setProblem] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  if (error !== null) return <Unread what="Your measurements" error={error} />;
  if (data === null) return <Reading />;
  const master = data.sets.find((s) => s.kind === 'master');
  const make = async (body: Record<string, unknown>): Promise<void> => {
    const r = await send('/api/portal/me/measurements', 'PUT', body);
    setProblem(r.ok ? null : errorOf(r.body));
    await reload();
  };
  const missing = data.productions.filter((p) => !data.sets.some((s) => s.kind === 'project' && s.projectId === p.id));
  return (
    <div className="ptl" data-testid="me-measurements">
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="me-problem">{problem}</p>}
      {master === undefined ? <button type="button" className="button button--primary button--sm" onClick={() => { void make({ kind: 'master', values: {} }); }} data-testid="me-make-master">Start your master chart</button> : null}
      {data.sets.map((s) => (
        <MeasureCard key={s.id} set={s} title={s.kind === 'project' ? data.productions.find((p) => p.id === s.projectId)?.title ?? s.name : s.name} master={master} reload={reload} />
      ))}
      {missing.map((p) => (
        <button key={p.id} type="button" className="button button--ghost button--sm" onClick={() => { void make({ kind: 'project', projectId: p.id, name: p.title, values: master?.values ?? {} }); }} data-testid="me-make-project" data-project={p.id}>
          Start a chart for {p.title}{master === undefined ? '' : ', from your master chart'}
        </button>
      ))}
      <div className="iws__tools">
        <input className="phx__input" placeholder="A custom chart, e.g. With heels" value={customName} onChange={(e) => setCustomName(e.target.value)} data-testid="me-custom-name" />
        <button type="button" className="button button--ghost button--sm" disabled={customName.trim() === ''} onClick={() => { void make({ kind: 'custom', name: customName.trim(), values: {} }).then(() => setCustomName('')); }} data-testid="me-make-custom">Add a custom chart</button>
      </div>
    </div>
  );
}

function MeasureCard({ set, title, master, reload }: { set: MeasureSet; title: string; master: MeasureSet | undefined; reload: () => Promise<void> }): React.ReactElement {
  const [values, setValues] = useState<Record<string, string>>(set.values);
  const [note, setNote] = useState<string | null>(null);
  const save = async (next: Record<string, string>): Promise<void> => {
    const r = await send('/api/portal/me/measurements', 'PUT', { id: set.id, values: next });
    // Reload BEFORE saying Saved: a chart started from the master right after must read the saved values.
    if (r.ok) await reload();
    setNote(r.ok ? 'Saved.' : errorOf(r.body));
  };
  const share = async (): Promise<void> => {
    const r = await send(`/api/portal/me/measurements/${encodeURIComponent(set.id)}/share`, 'POST');
    if (r.ok) await reload();
    setNote(r.ok ? 'Shared with the costume team. They see it beside their own chart and copy it only if they choose.' : errorOf(r.body));
  };
  return (
    <section className="iws__panel" aria-label={title} data-testid="me-set" data-set={set.id} data-kind={set.kind}>
      <h3 className="iws__title">{set.kind === 'master' ? 'Master chart' : title}</h3>
      <div className="ptl__fields">
        {MEAS_FIELDS.map(([k, label]) => (
          <label key={k} className="gig__field"><span>{label}</span>
            <input className="phx__input" value={values[k] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))} data-testid="me-field" data-field={k} /></label>
        ))}
      </div>
      <div className="iws__tools">
        <button type="button" className="button button--primary button--sm" onClick={() => { void save(values); }} data-testid="me-save">Save</button>
        {set.kind !== 'master' && master !== undefined ? (
          <button type="button" className="button button--ghost button--sm" onClick={() => { const next = { ...values, ...master.values }; setValues(next); void save(next); }} data-testid="me-copy-master">Copy from master</button>
        ) : null}
        {set.kind === 'project' ? (
          <button type="button" className="button button--ghost button--sm" onClick={() => { void share(); }} data-testid="me-share">{set.sharedAt === null ? 'Share with costume team' : 'Share again'}</button>
        ) : null}
      </div>
      {set.kind === 'project' ? <p className="know__hint" data-testid="me-shared">{set.sharedAt === null ? 'Not shared with the costume team.' : `Shared ${new Date(set.sharedAt).toLocaleDateString('en-IN')}.`}</p> : null}
      {note === null ? null : <p className="know__hint" role="status">{note}</p>}
    </section>
  );
}

interface GalleryItem { id: string; fileId: string; kind: string; movie: string; scene: string; role: string; tags: string[]; note: string }

/* preview36's chip labels for a gallery's kinds (`galLabel`, design 16412). */
const GALLERY_LABEL: Record<string, string> = { 'My role': 'Roles I played', 'Favourite look': 'Favourite looks', 'My work': 'My work', Inspiration: 'Inspiration' };

/**
 * A person's own gallery (preview36 `renderCastGallery`, design 16344–16359):
 * All and each kind as chips with their counts, then the pictures. A
 * student's fields are named as preview36 names them for a student — the
 * project and the character or brief — and everyone else's as before.
 */
export function MyGallery({ kinds, student = false }: { kinds: string[]; student?: boolean }): React.ReactElement {
  const { data, error, reload } = usePortal<{ items: GalleryItem[] }>('/me/gallery');
  const [filter, setFilter] = useState('All');
  const [form, setForm] = useState({ kind: kinds[0] ?? 'My role', movie: '', scene: '', role: '', tags: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (error !== null) return <Unread what="Your gallery" error={error} />;
  if (data === null) return <Reading />;
  const add = async (): Promise<void> => {
    if (file === null) { setProblem('Choose a picture.'); return; }
    setBusy(true);
    const up = await uploadFile(file, { kind: 'picture' });
    if (!up.ok) { setProblem(up.error); setBusy(false); return; }
    const r = await send('/api/portal/me/gallery', 'POST', { ...form, fileId: up.file.id, tags: form.tags.split(',').map((t) => t.trim()).filter((t) => t !== '') });
    setProblem(r.ok ? null : errorOf(r.body));
    if (r.ok) { setFile(null); setForm((f) => ({ ...f, movie: '', scene: '', role: '', tags: '', note: '' })); }
    await reload();
    setBusy(false);
  };
  const field = (k: 'movie' | 'scene' | 'role' | 'tags' | 'note', label: string) => (
    <label className="gig__field"><span>{label}</span>
      <input className="phx__input" value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} data-testid="gallery-field" data-field={k} /></label>
  );
  return (
    <div className="ptl" data-testid="me-gallery">
      <section className="iws__panel" aria-label="Add a picture">
        <h3 className="iws__title">Add a picture</h3>
        <input type="file" accept="image/*" aria-label="The picture" onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-testid="gallery-file" />
        <label className="gig__field"><span>Kind</span>
          <select className="phx__input" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))} data-testid="gallery-kind">
            {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
          </select></label>
        {field('movie', student ? 'Project' : 'Movie')}{field('scene', 'Scene')}{field('role', student ? 'Character or brief' : 'Role')}{field('tags', 'Tags, separated by commas')}{field('note', 'Note')}
        {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
        <button type="button" className="button button--primary button--sm" disabled={busy} onClick={() => { void add(); }} data-testid="gallery-add">Add to my gallery</button>
      </section>
      <div className="tlib__chips" role="group" aria-label="Show in your gallery">
        {['All', ...kinds].map((k) => (
          <button key={k} type="button" className={`tlib__chip${filter === k ? ' is-current' : ''}`} aria-pressed={filter === k}
            data-testid="gallery-chip" data-kind={k} onClick={() => setFilter(k)}>
            {GALLERY_LABEL[k] ?? k} <span className="tlib__chip-count">{k === 'All' ? data.items.length : data.items.filter((i) => i.kind === k).length}</span>
          </button>
        ))}
      </div>
      {data.items.length === 0 ? <p className="know__hint" data-testid="gallery-empty">Nothing in your gallery yet.</p> : (
        <ul className="ptl__looks">
          {data.items.filter((i) => filter === 'All' || i.kind === filter).map((i) => (
            <li key={i.id} className="ptl__look" data-testid="gallery-item" data-item={i.id}>
              <ServerImage fileId={i.fileId} alt={[i.kind, i.movie, i.role].filter((x) => x !== '').join(', ')} className="ptl__pic" />
              <b>{i.kind}</b>
              <small>{[i.movie, i.scene, i.role].filter((x) => x !== '').join(' · ')}</small>
              {i.tags.length === 0 ? null : <small>{i.tags.join(', ')}</small>}
              {i.note === '' ? null : <p>{i.note}</p>}
              <button type="button" className="room__link" onClick={() => { void send(`/api/portal/me/gallery/${encodeURIComponent(i.id)}`, 'DELETE').then(() => reload()); }} data-testid="gallery-remove">Remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface Board { id: string; name: string; images: { id: string; fileId: string; caption: string }[] }

export function MyMoodboards(): React.ReactElement {
  const { data, error, reload } = usePortal<{ boards: Board[] }>('/me/boards');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (error !== null) return <Unread what="Your mood boards" error={error} />;
  if (data === null) return <Reading />;
  const make = async (): Promise<void> => {
    const r = await send('/api/portal/me/boards', 'POST', { name: name.trim() });
    setProblem(r.ok ? null : errorOf(r.body));
    if (r.ok) setName('');
    await reload();
  };
  const addImage = async (board: string, f: File): Promise<void> => {
    const up = await uploadFile(f, { kind: 'picture' });
    if (!up.ok) { setProblem(up.error); return; }
    const r = await send(`/api/portal/me/boards/${encodeURIComponent(board)}/images`, 'POST', { fileId: up.file.id });
    setProblem(r.ok ? null : errorOf(r.body));
    await reload();
  };
  return (
    <div className="ptl" data-testid="me-moodboards">
      <div className="iws__tools">
        <input className="phx__input" placeholder="A new board, e.g. Favourite eras" value={name} onChange={(e) => setName(e.target.value)} data-testid="board-name" />
        <button type="button" className="button button--primary button--sm" disabled={name.trim() === ''} onClick={() => { void make(); }} data-testid="board-make">Make a board</button>
      </div>
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      {data.boards.length === 0 ? <p className="know__hint" data-testid="boards-empty">No boards yet.</p> : data.boards.map((b) => (
        <section key={b.id} className="iws__panel" aria-label={b.name} data-testid="board" data-board={b.id}>
          <h3 className="iws__title">{b.name} <span>{b.images.length}</span></h3>
          <label className="button button--ghost button--sm">Add a picture
            <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void addImage(b.id, f); }} data-testid="board-add" /></label>
          <ul className="ptl__looks">
            {b.images.map((i) => (
              <li key={i.id} className="ptl__look" data-testid="board-image"><ServerImage fileId={i.fileId} alt={i.caption === '' ? `A picture on ${b.name}` : i.caption} className="ptl__pic" />{i.caption === '' ? null : <small>{i.caption}</small>}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
