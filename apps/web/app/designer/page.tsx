/**
 * DESIGNER HOUSE — OVERVIEW, as preview36 draws it (layer 23's `dw-overview`;
 * the designer's pages as preview36, 23–24 November 2026).
 *
 * In preview36's order: the greeting card with its tasks line and three
 * actions, the "Ask Costume AI" research bar, four KPI tiles, "Jump to" and
 * Recent Activity. Every figure is a count or sum of stored rows — from
 * `/v1/designer/overview`, `/v1/needs-me`, `/v1/purchase-bills`,
 * `/v1/sales-bills`, `/v1/projects`, `/v1/production-houses`,
 * `/v1/nav-counts` and `/v1/activity` — worked out in lib/designer-overview.ts.
 * The design's own figures ("3 tasks", "$12,400", "142", "$48.2K", "6
 * verified workshops") were invented and are not copied: a zero says so
 * plainly, and a failed read leaves its part out rather than guessing.
 *
 * The research bar is preview36's (it had been a quick-note bar): it opens the
 * working Costume AI Research on the AI Research tab with the question asked.
 * The quick note lives on that tab now, beside the notes it adds to.
 *
 * The feed shows its latest eight events. "See all" opens the rest of this
 * same feed, `?activity=all`, kept in the URL so Back returns to it.
 */
import Link from 'next/link';

import { DesignerFrame } from '../../components/DesignerFrame';
import { DesignerGreeting } from '../../components/DesignerGreeting';
import { FluentIcon, type FluentName } from '../../components/FluentIcon';
import { ApiUnreachable } from '../../components/StatePanels';
import { Tally } from '../../components/Tally';
import {
  ago, changeFromLast, housesAcross, monthBefore, monthOf, pendingInvoices, revenueIn, startedIn,
  type Amount, type PurchaseBill, type SalesBill,
} from '../../lib/designer-overview';
import { approx, money } from '../../lib/money';
import { type NavCounts } from '../../lib/nav';
import { loadProjectRows } from '../../lib/project-profile';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Overview {
  today: { ordersDueThisWeek: number; openRequests: number; shipmentsInTransit: number };
  tiles: { productions: number; characters: number; openOrders: number; overdueOrders: number;
    spendThisMonth: { currency: string; totalMinor: number; invoices: number }[] };
}
/** `kind` and `id` together are the event's identity: the id of the row it reports. */
interface Event { kind: string; id: string; label: string; detail: string | null; href: string | null; at: string; who: string | null }
interface NeedsMe { sources: { key: string; count: number }[]; failed: string[] }
interface House { name: string; retired?: boolean }
type ProjectRow = { id: string; productionHouseId?: string | null; createdAt?: string | null };

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const amounts = (xs: readonly Amount[]): string => xs.map((a) => money(a.minor, a.currency)).join(' + ');

/** How many of the feed's events the overview shows until "See all" is chosen. */
const LATEST = 8;

/** Each feed kind's icon (preview36 draws a glyph in a circle per row) and the word its row says. */
const EVENT: Record<string, { icon: FluentName; word: string }> = {
  breakdown: { icon: 'film-frames', word: 'Breakdown' },
  order: { icon: 'package', word: 'Order' },
  request: { icon: 'scissors', word: 'Request' },
  pattern: { icon: 'straight-ruler', word: 'Pattern' },
  message: { icon: 'speech-balloon', word: 'Message' },
  shipment: { icon: 'delivery-truck', word: 'Shipment' },
  review: { icon: 'sparkles', word: 'Review' },
  vendor: { icon: 'sewing-needle', word: 'Workshop' },
  inventory: { icon: 'package', word: 'Inventory' },
  quote: { icon: 'receipt', word: 'Quote' },
  client: { icon: 'clapper-board', word: 'Client' },
  brand: { icon: 'shopping-bags', word: 'Brand' },
  article: { icon: 'page-facing-up', word: 'Article' },
  closet: { icon: 't-shirt', word: 'Closet' },
  note: { icon: 'light-bulb', word: 'Research note' },
};

/** One read: its body, or null when it failed — never a guess in its place. */
async function read<T>(run: () => Promise<{ ok: boolean; body: T }>): Promise<T | null> {
  try {
    const r = await run();
    return r.ok ? r.body : null;
  } catch {
    return null;
  }
}

export default async function DesignerOverview(
  { searchParams }: { searchParams: Promise<{ activity?: string | string[] }> },
): Promise<React.ReactElement> {
  const everything = (await searchParams).activity === 'all';
  const session = await readSession();
  let overview: Overview | null = null;
  let events: Event[] | null = null;
  let counts: NavCounts | null = null;
  let needs: NeedsMe | null = null;
  let purchase: PurchaseBill[] | null = null;
  let sales: SalesBill[] | null = null;
  let rows: ProjectRow[] | null = null;
  let houses: House[] | null = null;
  let name = 'there';
  if (session !== null) {
    const [o, a, c, me, n, pb, sb, pr, h] = await Promise.all([
      read(() => apiFetch<Overview>(session, `/v1/designer/overview?projectId=${session.projectId}`)),
      read(() => apiFetch<{ events: Event[] }>(session, '/v1/activity')),
      read(() => apiFetch<{ counts: NavCounts }>(session, `/v1/nav-counts?projectId=${session.projectId}`)),
      read(() => apiFetch<{ displayName: string | null; callName?: string | null; email: string }>(session, '/v1/me')),
      read(() => apiFetch<NeedsMe>(session, '/v1/needs-me')),
      read(() => apiFetch<{ bills: PurchaseBill[] }>(session, '/v1/purchase-bills')),
      read(() => apiFetch<{ bills: SalesBill[] }>(session, '/v1/sales-bills')),
      loadProjectRows<ProjectRow>(session),
      read(() => apiFetch<{ houses: House[] }>(session, '/v1/production-houses')),
    ]);
    overview = o;
    events = a?.events ?? null;
    counts = c?.counts ?? null;
    // Sir's "What should we call you?" (Settings › General, 0181) greets, when it is set.
    if (me !== null) name = me.callName ?? me.displayName ?? me.email;
    needs = n !== null && Array.isArray(n.sources) ? n : null;
    purchase = pb !== null && Array.isArray(pb.bills) ? pb.bills : null;
    sales = sb !== null && Array.isArray(sb.bills) ? sb.bills : null;
    rows = pr.ok ? pr.value : null;
    houses = h !== null && Array.isArray(h.houses) ? h.houses.filter((x) => x.retired !== true) : null;
  }

  const now = new Date();
  const month = monthOf(now);
  const today = overview?.today;
  const tiles = overview?.tiles;
  /* "N tasks": everything "Needs you" lists for this person, from the sources that answered. */
  const tasks = needs === null ? null : needs.sources.reduce((t, s) => t + s.count, 0);
  /* "unanswered chats with tailors": open tailor requests where the workshop wrote last, or quoted. */
  const chats = needs === null ? null : needs.sources.find((s) => s.key === 'tailor')?.count ?? 0;
  const pending = purchase === null ? null : pendingInvoices(purchase);
  const revenue = sales === null ? null : revenueIn(sales, month);
  const change = sales === null || revenue === null ? null : changeFromLast(revenue, revenueIn(sales, monthBefore(month)));
  const started = rows === null ? null : startedIn(rows, month);
  const houseCount = rows === null ? null : housesAcross(rows);

  const houseNames = houses === null ? null : houses.map((x) => x.name);
  const jump: { href: string; title: string; sub: string; testid: string; icon: FluentName; tone: string }[] = [
    { href: '/scene', title: 'Scene Studio', sub: 'Break down scripts, manage every scene’s costume plan', testid: 'scene', icon: 'clapper-board', tone: 'navy' },
    {
      href: '/vendors', title: 'Tailor Network', testid: 'vendors', icon: 'scissors', tone: 'teal',
      sub: counts === null ? 'Open profiles & orders' : [plural(counts.vendors, 'workshop'),
        ...(today === undefined ? ['open profiles & orders']
          : [plural(today.openRequests, 'open request'), `${plural(today.shipmentsInTransit, 'shipment')} in transit`])].join(' · '),
    },
    { href: '/characters', title: 'Characters', sub: counts === null ? 'Profiles with measurements & looks' : `${plural(counts.characters, 'character profile')} with measurements & looks`, testid: 'characters', icon: 'performing-arts', tone: 'ochre' },
    { href: '/content', title: 'Content Types', sub: 'Film, series, commercial and more', testid: 'content', icon: 'card-index-dividers', tone: 'blue' },
    { href: '/content-studio', title: 'Content Studio', sub: counts === null ? 'Your scripts, preview as e-book' : `${plural(counts.scripts, 'script')} · preview as e-book`, testid: 'content-studio', icon: 'artist-palette', tone: 'navy' },
    { href: '/measurements', title: 'Sizes & Measurements', sub: counts === null ? 'Master size DB · families & analytics' : `Master size DB · ${plural(counts.charactersCurrent, 'character')} · families & analytics`, testid: 'sizes', icon: 'straight-ruler', tone: 'gold' },
    { href: '/moodboards', title: 'Moodboards', sub: counts === null ? 'Pinterest & your own pictures' : `${plural(counts.moodboards, 'board')} · Pinterest & your own pictures`, testid: 'moodboards', icon: 'pushpin', tone: 'ochre' },
    {
      href: '/houses', title: 'Production Houses', testid: 'houses', icon: 'classical-building', tone: 'teal',
      sub: houseNames === null ? 'The studios you work with'
        : houseNames.length === 0 ? 'No production houses yet'
          : `${plural(houseNames.length, 'active studio')} — ${houseNames.slice(0, 4).join(', ')}${houseNames.length > 4 ? '…' : ''}`,
    },
  ];

  /* The tasks line's three parts, each present only when its read answered; each keyed by what it says. */
  const parts: { key: string; node: React.ReactNode }[] = [];
  if (tasks !== null) {
    parts.push({ key: 'tasks', node: <>You have <Link href="/home" data-testid="designer-today-tasks">{plural(tasks, 'task')}</Link> waiting{tiles === undefined ? null : <> across {plural(tiles.productions, 'active project')}</>}</> });
  } else if (tiles !== undefined) {
    parts.push({ key: 'tasks', node: <>You have {plural(tiles.productions, 'active project')}</> });
  }
  if (pending !== null) {
    parts.push({ key: 'invoices', node: pending.length === 0
      ? <span data-testid="designer-today-invoices">no pending vendor invoices</span>
      : <><Link href="/designer/billing" data-testid="designer-today-invoices">{amounts(pending)}</Link> in pending vendor invoices</> });
  }
  if (chats !== null) {
    parts.push({ key: 'chats', node: chats === 0
      ? <span data-testid="designer-today-chats">no tailor chats waiting</span>
      : <><Link href="/tailor-requests" data-testid="designer-today-chats">{plural(chats, 'unanswered chat')}</Link> with tailors</> });
  }

  return (
    <DesignerFrame active="overview" title={<>Designer <em>House</em></>}>
      <section className="dhome__hello" data-testid="designer-hello">
        <div className="dhome__hello-text">
          <DesignerGreeting name={name} />
          {parts.length === 0 ? (
            <p className="tprof__error" role="alert" data-testid="designer-today-failed">Today&rsquo;s figures could not be read.</p>
          ) : (
            <p className="dhome__today" data-testid="designer-today">
              {parts.map((p) => <span key={p.key}>{p.key === parts[0]?.key ? null : ' · '}{p.node}</span>)}
            </p>
          )}
        </div>
        <div className="dhome__actions">
          <Link className="button button--ghost button--sm" href="/scene" data-testid="designer-go-scene">↗ Scene Studio</Link>
          <Link className="button button--ghost button--sm" href="/content-studio" data-testid="designer-go-canvas">↗ Content Studio</Link>
          <Link className="button button--sm" href="/projects/new" data-testid="designer-go-new">+ Start New Project</Link>
        </div>
      </section>

      {/* preview36's "Ask Costume AI" bar: the question goes to the working research, on the AI Research tab. */}
      <form className="dhome__ask" action="/designer/research" method="get" role="search" aria-label="Ask Costume AI" data-testid="designer-ask">
        <label className="visually-hidden" htmlFor="designer-ask-input">Ask Costume AI</label>
        <input id="designer-ask-input" name="q" className="dhome__ask-input" required maxLength={300} autoComplete="off"
          placeholder={'🔍 Ask Costume AI — “What’s the protocol for Napoleonic naval insignia?” — private research, never shared'}
          data-testid="designer-ask-input" />
        <button type="submit" className="dhome__ask-go" data-testid="designer-ask-go">✨ Research</button>
      </form>

      {tiles === undefined ? <ApiUnreachable what="the overview" /> : (
        <dl className="dhome__tiles" data-testid="designer-tiles">
          <div className="dhome__tile">
            <dt>Active Projects</dt>
            <dd data-testid="designer-tile-productions"><Tally value={tiles.productions} /></dd>
            <dd className="dhome__tile-note" data-testid="designer-tile-productions-note">
              {started === null ? 'in this organisation' : started === 0 ? 'none new this month' : `+${started} this month`}
            </dd>
          </div>
          <div className="dhome__tile dhome__tile--blue">
            <dt>Cast &amp; Characters</dt>
            <dd data-testid="designer-tile-characters"><Tally value={tiles.characters} /></dd>
            <dd className="dhome__tile-note" data-testid="designer-tile-characters-note">
              {houseCount === null ? 'from the parser' : houseCount === 0 ? 'no production house set' : `across ${plural(houseCount, 'house')}`}
            </dd>
          </div>
          <div className="dhome__tile dhome__tile--ochre">
            <dt>Open POs</dt>
            <dd data-testid="designer-tile-orders"><Tally value={tiles.openOrders} /></dd>
            <dd className={`dhome__tile-note${tiles.overdueOrders > 0 ? ' is-down' : ''}`} data-testid="designer-tile-orders-note">
              {tiles.overdueOrders === 0 ? 'none overdue' : `${tiles.overdueOrders} overdue`}
              {today === undefined ? null : ` · ${today.ordersDueThisWeek} due this week`}
            </dd>
          </div>
          <div className="dhome__tile dhome__tile--green">
            <dt>This Month Revenue</dt>
            <dd data-testid="designer-tile-revenue">
              {revenue === null ? 'Not read' : revenue.length === 0 ? 'None billed' : <Tally value={revenue.map((r) => approx(r.minor, r.currency)).join(' + ')} />}
            </dd>
            <dd className={`dhome__tile-note${change !== null && change.minor < 0 ? ' is-down' : ''}`} data-testid="designer-tile-revenue-note">
              {change === null || (revenue !== null && revenue.length === 0 && change.minor === 0) ? 'from sales bills sent or paid'
                : change.minor === 0 ? 'same as last month'
                  : `${change.minor > 0 ? '+' : '−'}${approx(Math.abs(change.minor), change.currency)} vs last`}
            </dd>
          </div>
        </dl>
      )}

      <h3 className="dhome__title">Jump to</h3>
      <ul className="dhome__jump">
        {jump.map((j) => (
          <li key={j.testid}>
            <Link className="dhome__jump-tile" href={j.href} data-tone={j.tone} data-testid={`designer-jump-${j.testid}`}>
              <span className="dhome__jump-icon" aria-hidden="true"><FluentIcon name={j.icon} size={18} /></span>
              <b>{j.title}</b><small>{j.sub}</small>
            </Link>
          </li>
        ))}
      </ul>

      <div className="dhome__activity-head">
        <h3 className="dhome__title">Recent Activity</h3>
        {events === null || events.length <= LATEST ? null : everything ? (
          <Link className="dhp__more" href="/designer" scroll={false} data-testid="designer-activity-fewer">Show fewer</Link>
        ) : (
          <Link className="dhp__more" href="/designer?activity=all" scroll={false} data-testid="designer-activity-all">
            See all<span className="visually-hidden"> recent activity</span>
          </Link>
        )}
      </div>
      {events === null ? <p className="tprof__error" role="alert">The activity could not be read.</p> : null}
      {events !== null && events.length === 0 ? <p className="tprof__muted" data-testid="designer-activity-empty">Nothing has happened here yet. Records appear as your team adds them.</p> : null}
      <ol className="dhome__activity dhome__activity--feed" data-testid="designer-activity">
        {(events ?? []).slice(0, everything ? undefined : LATEST).map((e) => {
          const kind = EVENT[e.kind] ?? { icon: 'file-folder' as const, word: e.kind };
          return (
            <li key={`${e.kind}:${e.id}`} className="dhome__event" data-testid="designer-event" data-kind={e.kind} data-event={`${e.kind}:${e.id}`}>
              <span className="dhome__event-icon" aria-hidden="true"><FluentIcon name={kind.icon} size={15} lazy /></span>
              <span className="dhome__event-what">
                {e.href === null ? <b>{e.label}</b> : <Link href={e.href}><b>{e.label}</b></Link>}
                <small className="dhome__event-kind">{[kind.word, e.detail, e.who ?? 'Someone'].filter((x): x is string => x !== null && x !== '').join(' · ')}</small>
              </span>
              <time className="dhome__event-meta" dateTime={e.at} title={new Date(e.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}>{ago(e.at, now)}</time>
            </li>
          );
        })}
      </ol>
    </DesignerFrame>
  );
}
