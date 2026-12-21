/**
 * A PRODUCTION'S PROFILE TABS THAT ARE YOUR TEAM'S RECORDS (preview36 layer
 * 23's `projectProfile`, the parts the app already stores): its cast, scenes,
 * the places its script is set in, its budget, vendors, tailors and house.
 *
 * Server components; nothing here is kept in the browser. Every list that
 * could not be read says so in words — a failed read is never an empty one —
 * and a scene's number is the script's own or `#N`, our count, marked as ours
 * (lib/character-script.ts `sceneLabel`).
 */
import Link from 'next/link';

import type { Scene } from '../lib/api';
import { sceneLabel } from '../lib/character-script';
import { printsSceneNumbers } from '../lib/scene-frame';
import { money } from '../lib/money';
import {
  currentScript, housePlaceLine, loadActors, loadCharacters, loadContact, loadHouses, loadProjects, loadScenes, loadScripts,
  type ActorContact, type Loaded,
} from '../lib/project-profile';
import { mailtoLink, telLink, whatsappLink } from '../lib/project-preview';
import { apiFetch, readSession } from '../lib/proxy';
import type { PlanView } from '../lib/budget-plan';
import type { RequestCard } from '../lib/tailor-requests';
import { KeptFees, SwitchAndOpen } from './ProjectBannerDetails';
import { hrefFor } from '../lib/entities';
import { HeadingWithMark } from './CorrectedMark';
import { EarlierReading } from './EarlierReading';
import { correctionOf } from '../lib/heading-correction';

function Unreadable({ what }: { what: string }): React.ReactElement {
  return <p className="prj__note" role="alert" data-testid="project-unreadable">{what} could not be read. Nothing here is guessed; reload to try again.</p>;
}

function Empty({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="prj__empty" data-testid="project-empty">{children}</div>;
}

/* ── Cast ──────────────────────────────────────────────────────────────── */

export async function ProjectCast({ projectId }: { projectId: string }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unreadable what="The cast" />;
  const [characters, actors] = await Promise.all([loadCharacters(session, projectId), loadActors(session)]);
  if (!characters.ok) return <Unreadable what="The cast" />;
  if (characters.value.length === 0) {
    return (
      <Empty>
        <b>No characters yet.</b> Characters come from the script: every name that speaks, as the
        parser reads it. Upload the script in Scene Studio and they appear here.
      </Empty>
    );
  }
  /* Who plays whom, by the character's id — the link made on each character's page. */
  const castBy = new Map<string, { id: string; name: string }>();
  if (actors.ok) {
    for (const a of actors.value) for (const c of a.castAs) if (c.projectId === projectId) castBy.set(c.characterId, { id: a.id, name: a.name });
  }
  const linked = [...new Set([...castBy.values()].map((a) => a.id))];
  const contacts = new Map<string, Loaded<ActorContact>>(
    await Promise.all(linked.map(async (id) => [id, await loadContact(session, id)] as const)),
  );
  return (
    <div className="prj__grid" data-testid="project-cast">
      {characters.value.map((c) => {
        const actor = castBy.get(c.id);
        const contact = actor === undefined ? undefined : contacts.get(actor.id);
        const k = contact?.ok === true ? contact.value : null;
        const tel = k?.phone == null ? null : telLink(k.phone);
        const wa = k?.phone == null ? null : whatsappLink(k.phone);
        const mail = k?.email == null ? null : mailtoLink(k.email);
        return (
          <article key={c.id} className="prj__card" data-testid="project-cast-row" data-character={c.id}>
            <h3 className="prj__card-title">{actor?.name ?? (actors.ok ? 'No actor linked' : 'Actor could not be read')}</h3>
            <p className="prj__card-sub">as {c.canonicalName}</p>
            <dl className="prj__mini">
              {/* A name only an earlier reading printed: its counts are that reading's, so it says so instead. */}
              <div><dt>Scenes</dt><dd>{c.leftBehind ? <EarlierReading /> : c.sceneCount}</dd></div>
              {c.leftBehind ? null : <div><dt>Speaks in</dt><dd>{c.speakingSceneCount}</dd></div>}
              <div><dt>Costumes</dt><dd>{c.costumeCount}</dd></div>
              <div><dt>Measured</dt><dd>{c.hasMeasurements ? 'Yes' : 'Not yet'}</dd></div>
            </dl>
            {actor === undefined ? null : contact?.ok !== true ? (
              <p className="prj__card-note">Contact could not be read.</p>
            ) : (
              <ul className="prj__contact">
                {k?.phone ? <li>{k.phone}</li> : null}
                {k?.email ? <li>{k.email}</li> : null}
                {k?.agent ? <li>Agent: {k.agent}</li> : null}
                {!k?.phone && !k?.email && !k?.agent ? <li className="prj__card-note">No contact recorded.</li> : null}
              </ul>
            )}
            <div className="prj__card-acts">
              {tel === null ? null : <a className="button button--ghost button--sm" href={tel}>Call</a>}
              {wa === null ? null : <a className="button button--ghost button--sm" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              {mail === null ? null : <a className="button button--ghost button--sm" href={mail}>Email</a>}
              <Link className="button button--ghost button--sm" href={hrefFor('character', c.id)}>Character page</Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* ── Scenes, and the places the script is set in ───────────────────────── */

type ScenesRead =
  | { state: 'unreadable' }
  | { state: 'no-script' }
  | { state: 'ok'; scenes: Scene[]; scriptName: string };

async function scenesOf(projectId: string): Promise<ScenesRead> {
  const session = await readSession();
  if (session === null) return { state: 'unreadable' };
  const scripts = await loadScripts(session, projectId);
  if (!scripts.ok) return { state: 'unreadable' };
  const script = currentScript(scripts.value);
  if (script === undefined) return { state: 'no-script' };
  const scenes = await loadScenes(session, projectId, script.id);
  return scenes.ok ? { state: 'ok', scenes: scenes.value, scriptName: script.filename } : { state: 'unreadable' };
}

export async function ProjectScenes({ projectId, current }: { projectId: string; current: boolean }): Promise<React.ReactElement> {
  const read = await scenesOf(projectId);
  if (read.state === 'unreadable') return <Unreadable what="The scenes" />;
  if (read.state === 'no-script') {
    return <Empty><b>No scenes yet.</b> Scenes come from the script, found by the parser. Upload it in Scene Studio.</Empty>;
  }
  return (
    <div className="prj__stack" data-testid="project-scenes">
      <div className="prj__row-head">
        <p className="prj__muted">{read.scenes.length} scene{read.scenes.length === 1 ? '' : 's'} in {read.scriptName}, as the parser found them.</p>
        <SwitchAndOpen projectId={projectId} current={current} href="/scene" label="Open in Scene Studio" testid="project-scenes-studio" />
      </div>
      <div className="table-scroll">
        <table className="prj__table">
          <thead><tr><th>Scene</th><th>Heading</th><th>Speaking</th></tr></thead>
          <tbody>
            {read.scenes.map((s) => {
              const label = sceneLabel(s, printsSceneNumbers(read.scenes));
              const speaking = s.characters.filter((c) => c.speaking).length;
              return (
                <tr key={s.id} data-testid="project-scene-row" data-scene={s.fingerprint}>
                  <td className={label.ours ? 'prj__ours' : undefined} data-testid="scene-label">
                    {label.text}{label.ours ? <span className="visually-hidden"> (our count; the script prints no number)</span> : null}
                    {s.origin === 'added' ? <span className="prj__flag">added by your team</span> : null}
                  </td>
                  <td><HeadingWithMark scene={s} empty="" /></td>
                  <td>{speaking}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface Place { name: string; intExt: Set<string>; times: Set<string>; scenes: string[] }

/**
 * The places the script is set in: each heading's location, as printed,
 * grouped. Counting headings, not guessing — a place named only in action
 * lines is not here, and the page says that is where the list comes from.
 */
export async function ScriptLocations({ projectId }: { projectId: string }): Promise<React.ReactElement> {
  const read = await scenesOf(projectId);
  if (read.state === 'unreadable') return <Unreadable what="The script's places" />;
  if (read.state === 'no-script') return <p className="prj__muted" data-testid="project-script-places-none">No script yet, so no places from it.</p>;
  const places = new Map<string, Place>();
  for (const s of read.scenes) {
    if (s.location === null || s.location.trim() === '') continue;
    const key = s.location.trim().toUpperCase();
    const at = places.get(key) ?? { name: s.location.trim(), intExt: new Set<string>(), times: new Set<string>(), scenes: [] };
    if (s.intExt !== null) at.intExt.add(s.intExt);
    if (s.timeOfDay !== null) at.times.add(s.timeOfDay);
    at.scenes.push(sceneLabel(s, printsSceneNumbers(read.scenes)).text);
    places.set(key, at);
  }
  const list = [...places.values()].sort((a, b) => b.scenes.length - a.scenes.length || a.name.localeCompare(b.name));
  const corrected = read.scenes.filter((s) => correctionOf(s) !== null).length;
  return (
    <section className="prj__stack" data-testid="project-script-places">
      <h3 className="prj__h">From the script</h3>
      <p className="prj__muted">Every place a scene heading names in {read.scriptName}, grouped. A place named only inside a scene is not counted.</p>
      {/* The script's places, said as such: a heading a person corrected is listed as the script prints it, and the
          page says how many, rather than leaving a corrected scene under the script's place unmarked. */}
      {corrected > 0 ? (
        <p className="prj__muted" data-testid="project-script-places-corrected">
          {corrected} scene heading{corrected === 1 ? ' was' : 's were'} corrected by hand; {corrected === 1 ? 'it is' : 'they are'} listed here as the script prints {corrected === 1 ? 'it' : 'them'}.
        </p>
      ) : null}
      {list.length === 0 ? <p className="prj__muted">No scene heading names a place.</p> : (
        <ul className="prj__grid">
          {list.map((p) => (
            <li key={p.name} className="prj__card" data-testid="project-script-place">
              <h4 className="prj__card-title">{p.name}</h4>
              <p className="prj__card-sub">{[...p.intExt].join(' / ') || 'No INT/EXT printed'}{p.times.size === 0 ? '' : ` · ${[...p.times].join(', ')}`}</p>
              <p className="prj__muted">{p.scenes.length} scene{p.scenes.length === 1 ? '' : 's'}: {p.scenes.slice(0, 8).join(', ')}{p.scenes.length > 8 ? `, and ${p.scenes.length - 8} more` : ''}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ── Budget ─────────────────────────────────────────────────────────────── */

export async function ProjectBudget({ projectId, current }: { projectId: string; current: boolean }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unreadable what="The budget" />;
  const scripts = await loadScripts(session, projectId);
  const script = scripts.ok ? currentScript(scripts.value) : undefined;
  let plan: Loaded<PlanView> | null = null;
  if (script !== undefined) {
    try {
      const r = await apiFetch<PlanView>(session, `/v1/scripts/${script.id}/budget-plan?projectId=${projectId}`);
      plan = r.ok ? { ok: true, value: r.body } : { ok: false, status: r.status };
    } catch {
      plan = { ok: false, status: 503 };
    }
  }
  const t = plan?.ok === true ? plan.value.totals : null;
  const cur = t?.currency ?? null;
  return (
    <div className="prj__stack" data-testid="project-budget">
      {!scripts.ok ? <Unreadable what="The budget" /> : script === undefined ? (
        <Empty><b>No budget plan yet.</b> A plan is built on the script's costumes, so it starts once the script is in.</Empty>
      ) : plan?.ok !== true ? <Unreadable what="The budget plan" /> : (
        <section className="prj__card" data-testid="project-budget-plan">
          <h3 className="prj__card-title">Costume budget plan</h3>
          {cur === null ? <p className="prj__muted">The plan has no currency set yet, so it has no totals.</p> : (
            <dl className="prj__mini">
              <div><dt>Allocated</dt><dd>{t?.allocatedMinor == null ? 'Not set' : money(t.allocatedMinor, cur)}</dd></div>
              <div><dt>Planned</dt><dd>{money(t?.total ?? 0, cur)}</dd></div>
              <div><dt>Projected</dt><dd>{t?.projectedMinor == null ? 'Cannot project yet' : money(t.projectedMinor, cur)}</dd></div>
              <div><dt>Invoiced</dt><dd>{money(plan.value.invoiced.minor, cur)}</dd></div>
            </dl>
          )}
          <SwitchAndOpen projectId={projectId} current={current} href="/budget/plan" label="Open the plan" testid="project-budget-open" />
        </section>
      )}
      <KeptFees projectId={projectId} />
    </div>
  );
}

/* ── Vendors: the purchase orders this production raised ───────────────── */

interface Po { id: string; vendorId: string; vendorName: string; title: string; status: string; dueOn: string | null; currency: string; totalMinor: number }

const OPEN_PO = new Set(['draft', 'sent', 'accepted', 'in_progress', 'ready']);

export async function ProjectVendors({ projectId }: { projectId: string }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unreadable what="The vendors" />;
  let orders: Po[] | null = null;
  try {
    const r = await apiFetch<{ orders?: Po[] }>(session, `/v1/projects/${projectId}/purchase-orders`);
    orders = r.ok ? r.body.orders ?? [] : null;
  } catch {
    orders = null;
  }
  if (orders === null) return <Unreadable what="The purchase orders" />;
  if (orders.length === 0) {
    return <Empty><b>No purchase orders yet.</b> A vendor appears here once this production orders from them, in the Tailor Network or in Vendors.</Empty>;
  }
  const byVendor = new Map<string, { name: string; orders: Po[] }>();
  for (const o of orders) {
    const at = byVendor.get(o.vendorId) ?? { name: o.vendorName, orders: [] };
    at.orders.push(o);
    byVendor.set(o.vendorId, at);
  }
  return (
    <ul className="prj__grid" data-testid="project-vendors">
      {[...byVendor.entries()].map(([id, v]) => {
        /* Summed per currency, never across them. */
        const totals = new Map<string, number>();
        for (const o of v.orders) totals.set(o.currency, (totals.get(o.currency) ?? 0) + o.totalMinor);
        const open = v.orders.filter((o) => OPEN_PO.has(o.status)).length;
        return (
          <li key={id} className="prj__card" data-testid="project-vendor" data-vendor={id}>
            <h3 className="prj__card-title"><Link href={hrefFor('vendor', id)}>{v.name}</Link></h3>
            <p className="prj__card-sub">{v.orders.length} order{v.orders.length === 1 ? '' : 's'} · {open} open</p>
            <p className="prj__muted">{[...totals.entries()].map(([c, m]) => money(m, c)).join(' · ')}</p>
          </li>
        );
      })}
    </ul>
  );
}

/* ── Tailors: the requests this production sent ─────────────────────────── */

const REQUEST_STATUS: Record<string, string> = { new: 'New', in_progress: 'In progress', quoted: 'Quoted', done: 'Done' };

export async function ProjectTailors({ projectId }: { projectId: string }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <Unreadable what="The tailor requests" />;
  let requests: RequestCard[] | null = null;
  try {
    const r = await apiFetch<{ requests?: RequestCard[] }>(session, `/v1/projects/${projectId}/tailor-requests`);
    requests = r.ok ? r.body.requests ?? [] : null;
  } catch {
    requests = null;
  }
  if (requests === null) return <Unreadable what="The tailor requests" />;
  if (requests.length === 0) {
    return <Empty><b>No requests sent yet.</b> A workshop appears here once this production sends it work from the Tailor Network.</Empty>;
  }
  const byWorkshop = new Map<string, { name: string; requests: RequestCard[] }>();
  for (const q of requests) {
    const at = byWorkshop.get(q.vendor.id) ?? { name: q.vendor.name, requests: [] };
    at.requests.push(q);
    byWorkshop.set(q.vendor.id, at);
  }
  return (
    <ul className="prj__grid" data-testid="project-tailors">
      {[...byWorkshop.entries()].map(([id, w]) => (
        <li key={id} className="prj__card" data-testid="project-tailor" data-vendor={id}>
          <h3 className="prj__card-title"><Link href={hrefFor('vendor', id)}>{w.name}</Link></h3>
          <p className="prj__card-sub">{w.requests.length} request{w.requests.length === 1 ? '' : 's'}</p>
          <ul className="prj__list">
            {w.requests.slice(0, 5).map((q) => (
              <li key={q.id}><Link href={hrefFor('tailor-request', q.id)}>{q.subject}</Link> <span className="prj__muted">· {REQUEST_STATUS[q.status] ?? q.status}</span></li>
            ))}
          </ul>
          {w.requests.length > 5 ? <Link className="prj__more" href="/tailor-requests">And {w.requests.length - 5} more in Tailor Requests</Link> : null}
        </li>
      ))}
    </ul>
  );
}

/* ── Production house ───────────────────────────────────────────────────── */

export async function ProjectHouse({ projectId, houseId }: { projectId: string; houseId: string | null }): Promise<React.ReactElement> {
  if (houseId === null) {
    return <Empty><b>No production house set.</b> Choose one in <Link href={hrefFor('production', projectId, { view: 'edit' })}>Edit project details</Link>.</Empty>;
  }
  const session = await readSession();
  if (session === null) return <Unreadable what="The production house" />;
  const [houses, list] = await Promise.all([loadHouses(session), loadProjects(session)]);
  if (!houses.ok) return <Unreadable what="The production house" />;
  const house = houses.value.find((h) => h.id === houseId);
  if (house === undefined) return <Unreadable what="The production house" />;
  const theirs = list.ok ? list.value.filter((p) => p.houseId === houseId) : null;
  return (
    <section className="prj__card" data-testid="project-house">
      <h3 className="prj__card-title">{house.name}</h3>
      <p className="prj__card-sub" data-testid="project-house-place">
        {housePlaceLine(house)}
        {house.retired ? ' · retired' : ''}
      </p>
      <h4 className="prj__h">Their productions here</h4>
      {theirs === null ? <p className="prj__muted">The productions could not be read.</p> : (
        <ul className="prj__list">
          {theirs.map((p) => <li key={p.id}>{p.id === projectId ? <b>{p.title}</b> : <Link href={hrefFor('production', p.id)}>{p.title}</Link>}</li>)}
        </ul>
      )}
      <p className="prj__card-acts">
        <Link className="button button--ghost button--sm" href={hrefFor('house', house.id)} data-testid="project-house-profile">The house&rsquo;s profile</Link>
        <Link className="prj__more" href="/houses">Every production house</Link>
      </p>
    </section>
  );
}
