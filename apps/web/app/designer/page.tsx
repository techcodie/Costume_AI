/**
 * DESIGNER HOME — OVERVIEW (design 5922–5987).
 *
 * The greeting, one line of real counts each linking to its list, a quick-add
 * research note, four tiles, "Jump to", and the activity feed. Every figure is
 * a count or sum of stored rows from `/v1/designer/overview`, `/v1/nav-counts`
 * and `/v1/activity`; a zero says so plainly, and a failed read says it failed.
 * The design's "3 tasks · $12,400 pending · 2 unread" were invented and are not
 * copied.
 *
 * The feed shows its latest eight events (before the deploy, 23 November 2026:
 * it listed all thirty the API sends). "See all" opens the rest of this same
 * feed, `?activity=all`, kept in the URL so Back returns to it. It does not
 * link to the studio's Activity log: that log records other things
 * (productions, members, costumes), so its page would not hold these rows.
 */
import Link from 'next/link';

import { DesignerFrame } from '../../components/DesignerFrame';
import { DesignerGreeting, QuickNote } from '../../components/DesignerGreeting';
import { ApiUnreachable } from '../../components/StatePanels';
import { money } from '../../lib/money';
import { navItem, type NavCounts } from '../../lib/nav';
import { apiFetch, readSession } from '../../lib/proxy';
import { Tally } from '../../components/Tally';

export const dynamic = 'force-dynamic';

interface Overview {
  today: { ordersDueThisWeek: number; openRequests: number; shipmentsInTransit: number };
  tiles: { productions: number; characters: number; openOrders: number; overdueOrders: number;
    spendThisMonth: { currency: string; totalMinor: number; invoices: number }[] };
}
/** `kind` and `id` together are the event's identity: the id of the row it reports. */
interface Event { kind: string; id: string; label: string; detail: string | null; href: string | null; at: string; who: string | null }

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** How many of the feed's events the overview shows until "See all" is chosen. */
const LATEST = 8;

export default async function DesignerOverview(
  { searchParams }: { searchParams: Promise<{ activity?: string | string[] }> },
): Promise<React.ReactElement> {
  const everything = (await searchParams).activity === 'all';
  const session = await readSession();
  let overview: Overview | null = null;
  let events: Event[] | null = null;
  let counts: NavCounts | null = null;
  let name = 'there';
  if (session !== null) {
    const [o, a, c, me] = await Promise.all([
      apiFetch<Overview>(session, `/v1/designer/overview?projectId=${session.projectId}`).catch(() => null),
      apiFetch<{ events: Event[] }>(session, '/v1/activity').catch(() => null),
      apiFetch<{ counts: NavCounts }>(session, `/v1/nav-counts?projectId=${session.projectId}`).catch(() => null),
      apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
    ]);
    overview = o?.ok === true ? o.body : null;
    events = a?.ok === true ? a.body.events : null;
    counts = c?.ok === true ? c.body.counts : null;
    if (me?.ok === true) name = me.body.displayName ?? me.body.email;
  }

  const today = overview?.today;
  /* Each card is named by the navigation item it opens, read by key, so a
     renamed item cannot leave a card using its old name. */
  const named = (key: string): string => navItem(key)?.name ?? key;
  const jump: { href: string | null; title: string; sub: string; testid: string }[] = [
    { href: '/scene', title: named('scene'), sub: 'Break down a script; every scene’s costume plan', testid: 'scene' },
    { href: '/vendors', title: named('vendors'), sub: counts === null ? 'Workshops and suppliers' : plural(counts.vendors, 'workshop'), testid: 'vendors' },
    { href: '/characters', title: named('characters'), sub: counts === null ? 'Profiles, measurements and looks' : plural(counts.characters, 'character'), testid: 'characters' },
    { href: '/content', title: named('content'), sub: 'Film, series, commercial and more', testid: 'content' },
    { href: '/content-studio', title: named('content-studio'), sub: counts === null ? 'A script library and reader' : plural(counts.scripts, 'script'), testid: 'content-studio' },
    { href: '/measurements', title: named('sizes'), sub: counts === null ? 'The cast’s sizes' : `${plural(counts.characters, 'character')} to measure`, testid: 'sizes' },
    { href: '/moodboards', title: named('moodboard'), sub: counts === null ? 'Boards for this production' : plural(counts.moodboards, 'board'), testid: 'moodboards' },
    { href: '/houses', title: named('houses'), sub: counts === null ? 'The studios you work with' : plural(counts.houses, 'house'), testid: 'houses' },
  ];

  return (
    <DesignerFrame active="overview" title={<>Designer <em>House</em></>}>
      <section className="dhome__hello">
        <DesignerGreeting name={name} />
        {today === undefined ? (
          <p className="tprof__error" role="alert" data-testid="designer-today-failed">Today&rsquo;s figures could not be read.</p>
        ) : (
          <p className="dhome__today" data-testid="designer-today">
            <Link href="/vendors" data-testid="designer-today-orders">{plural(today.ordersDueThisWeek, 'order')} due this week</Link>
            {' · '}
            <Link href="/vendors" data-testid="designer-today-requests">{plural(today.openRequests, 'open material request')}</Link>
            {' · '}
            <Link href="/vendors" data-testid="designer-today-shipments">{plural(today.shipmentsInTransit, 'shipment')} in transit</Link>
          </p>
        )}
        <div className="dhome__actions">
          <Link className="button button--ghost button--sm" href="/scene">Scene Studio</Link>
          <Link className="button button--ghost button--sm" href="/projects">Projects</Link>
        </div>
      </section>

      <QuickNote />

      {overview === null ? <ApiUnreachable what="the overview" /> : (
        <dl className="dhome__tiles" data-testid="designer-tiles">
          <div className="dhome__tile"><dt>Active productions</dt><dd data-testid="designer-tile-productions"><Tally value={overview.tiles.productions} /></dd><dd className="dhome__tile-note">in this organisation</dd></div>
          <div className="dhome__tile"><dt>Characters</dt><dd data-testid="designer-tile-characters"><Tally value={overview.tiles.characters} /></dd><dd className="dhome__tile-note">across them, from the parser</dd></div>
          <div className="dhome__tile"><dt>Open orders</dt><dd data-testid="designer-tile-orders"><Tally value={overview.tiles.openOrders} /></dd>
            <dd className="dhome__tile-note">{overview.tiles.overdueOrders === 0 ? 'none overdue' : `${overview.tiles.overdueOrders} overdue`}</dd></div>
          <div className="dhome__tile"><dt>Spend this month</dt>
            <dd data-testid="designer-tile-spend">{overview.tiles.spendThisMonth.length === 0 ? 'None recorded'
              : <Tally value={overview.tiles.spendThisMonth.map((s) => money(s.totalMinor, s.currency)).join(' + ')} />}</dd>
            <dd className="dhome__tile-note">from recorded invoices</dd></div>
        </dl>
      )}

      <h3 className="tprof__panel-title">Jump to</h3>
      <ul className="dhome__jump">
        {jump.map((j) => (
          <li key={j.testid}>
            {j.href === null ? (
              <span className="dhome__jump-tile is-disabled" aria-disabled="true" data-testid={`designer-jump-${j.testid}`}>
                <b>{j.title}</b><small>{j.sub}</small>
              </span>
            ) : (
              <Link className="dhome__jump-tile" href={j.href} data-testid={`designer-jump-${j.testid}`}><b>{j.title}</b><small>{j.sub}</small></Link>
            )}
          </li>
        ))}
      </ul>

      <div className="dhome__activity-head">
        <h3 className="tprof__panel-title">Recent activity</h3>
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
      <ol className="dhome__activity" data-testid="designer-activity">
        {(events ?? []).slice(0, everything ? undefined : LATEST).map((e) => (
          <li key={`${e.kind}:${e.id}`} className="dhome__event" data-testid="designer-event" data-kind={e.kind} data-event={`${e.kind}:${e.id}`}>
            <span className="dhome__event-kind">{e.kind}</span>
            <span className="dhome__event-what">
              {e.href === null ? <b>{e.label}</b> : <Link href={e.href}><b>{e.label}</b></Link>}
              {e.detail === null ? null : <small> · {e.detail}</small>}
            </span>
            <span className="dhome__event-meta">
              {e.who ?? 'Someone'} · <time dateTime={e.at}>{new Date(e.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</time>
            </span>
          </li>
        ))}
      </ol>
    </DesignerFrame>
  );
}
