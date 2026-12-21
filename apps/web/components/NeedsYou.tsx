/**
 * NEEDS YOU (Update 5, Prompt 15d; D55): what is waiting for you, at the top
 * of Home and, shorter, in the bell's panel.
 *
 * Computed by the server on every read and never stored, so it cannot go
 * stale; it reads again when something happens (live events, or every 30 s
 * where events are not reaching this browser).
 *
 * Each item says what it is, where (the production) and since when, with a
 * chip that opens it. A source that could not be read says so in its place.
 * "Nothing is waiting for you." is said only when EVERY source answered and
 * none had anything — never from a failed read.
 */
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { ENTITY_KINDS, isEntityKey, type EntityKey } from '../lib/entities';
import { formatDateTime } from '../lib/sizes';
import { useEvents } from '../lib/use-events';
import { EntityChip } from './EntityChip';
import { NavIcon } from './NavIcon';

interface NeedItem { key: string; what: string; label: string; kind: string | null; id: string | null; parent: string | null; where: string | null; since: string | null; project?: string | null }
interface NeedSource { key: string; count: number; items: NeedItem[] }
type Read = { state: 'loading' } | { state: 'unreadable' } | { state: 'ok'; sources: NeedSource[]; failed: string[] };

/** The sources in the order a person learns them, with their titles. */
export const NEED_SOURCES: readonly { key: string; title: string }[] = [
  { key: 'looks', title: 'Looks' },
  { key: 'tailor', title: 'Tailor requests' },
  { key: 'delivered', title: 'Delivered by workshops' },
  // preview36 completion: a sent tech pack waits for its assignee, or the studio's admins when nobody is assigned.
  { key: 'techpacks', title: 'Tech packs' },
  // 0233: a breakdown version waiting for the director's approval, or one the director asked changes to.
  { key: 'breakdowns', title: 'Breakdowns for approval' },
  { key: 'proposals', title: 'Proposals' },
  { key: 'applications', title: 'Applications and invitations' },
  { key: 'hires', title: 'Hire requests' },
  { key: 'students', title: 'Student registrations' },
  { key: 'unmeasured', title: 'Not measured yet' },
  { key: 'mail', title: 'Mail' },
  { key: 'plan', title: 'Your plan' },
];

/** The live events that can change what is waiting. */
const EVENTS = ['notification', 'look-review', 'tailor-request', 'proposal', 'activity'];

/**
 * WHERE A SOURCE'S ITEM OPENS, when that is not the record's own page; null
 * when it cannot be said, and the record's own chip is drawn instead.
 *
 * A production house is a guest of the studio (D32): the production's own
 * pages are closed to it, so a chip to `/projects/<id>` would open a refusal.
 * The proposals source lists only productions you are the house of
 * (routes/needs-me.ts), and the house decides a proposal in its portal, so
 * the item opens the portal's production (Appendix J, J.2).
 *
 * A look waiting for an approval or for notes opens on its production's look
 * reviews, at that look, where both are given and which everyone on the
 * production can open. Its costume's printed sheet, which it opened before, is
 * the studio's: a production house or a director following it read "Could not
 * load this character" (the guest sweep, 12 December 2026).
 */
const OPENS_IN_PORTAL: Partial<Record<string, (item: { id: string; project: string | null }) => string | null>> = {
  proposals: ({ id }) => `/portal/house/${encodeURIComponent(id)}`,
  looks: ({ id, project }) => (project === null ? null : `/portal/looks/${encodeURIComponent(project)}?look=${encodeURIComponent(id)}`),
};

/**
 * WHERE AN ITEM WITH NO ENTITY KIND OPENS, by its record's id (before the deploy,
 * 23 November 2026). A hire request is not a kind of record the registry links
 * to; it is read under Community's hire requests, where the studio's published
 * freelancers are. Before this its item had nothing to click.
 */
const OPENS_ON_PAGE: Partial<Record<string, (id: string) => string>> = {
  hires: (id) => `/graphic-designers?request=${encodeURIComponent(id)}`,
  // A registration is decided in the studio's queue, which lists every one waiting.
  students: () => '/students/registrations',
  // 0233: the version itself — the director decides on the document, and the team reads the comment there.
  breakdowns: (id) => `/breakdown/approvals/${encodeURIComponent(id)}`,
};

function Item({ item, source, heading }: { item: NeedItem; source: string; heading: string }): React.ReactElement {
  const kind = item.kind !== null && isEntityKey(item.kind) ? item.kind as EntityKey : null;
  const portal = item.id === null ? null : OPENS_IN_PORTAL[source]?.({ id: item.id, project: item.project ?? null }) ?? null;
  const onPage = OPENS_ON_PAGE[source];
  return (
    <li className="needs__item" data-testid="needs-item" data-item={item.key}>
      {/* Under a heading that already says it ("Not measured yet"), the same words on every row are noise: 48 rows of
          them on a freelancer's home. The row keeps its own words only where they add something. */}
      {item.what.trim().toLowerCase() === heading.trim().toLowerCase() ? null : <span className="needs__what">{item.what}</span>}
      {kind !== null && item.id !== null && portal !== null
        ? (
          <Link className="echip" href={portal} data-state="linked" data-kind={kind} data-identity={item.id} data-testid="needs-chip">
            <NavIcon name={ENTITY_KINDS[kind].icon} />
            <span className="echip__label">{item.label}</span>
          </Link>
        )
        : kind !== null && item.id !== null
        ? <EntityChip kind={kind} identity={item.id} label={item.label} parent={item.parent} testid="needs-chip" />
        : kind === null && item.id !== null && onPage !== undefined
        ? <Link className="needs__link" href={onPage(item.id)} data-identity={item.id} data-testid="needs-link">{item.label}</Link>
        : item.key.startsWith('limit:') || item.key === 'trial'
          ? <Link className="needs__link" href="/plans">{item.label}</Link>
          : <span className="needs__label">{item.label}</span>}
      {item.where === null ? null : <span className="needs__where">{item.where}</span>}
      {item.since === null ? null : <time className="needs__since" dateTime={item.since}>since {formatDateTime(item.since)}</time>}
    </li>
  );
}

export function NeedsYou({ compact = false }: { compact?: boolean }): React.ReactElement {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/needs-me', { cache: 'no-store' });
      if (!r.ok) { setRead({ state: 'unreadable' }); return; }
      const body = await r.json() as { sources?: NeedSource[]; failed?: string[] };
      if (!Array.isArray(body.sources) || !Array.isArray(body.failed)) { setRead({ state: 'unreadable' }); return; }
      setRead({ state: 'ok', sources: body.sources, failed: body.failed });
    } catch {
      setRead({ state: 'unreadable' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEvents(EVENTS, () => { void load(); });

  const testid = compact ? 'needs-you-short' : 'needs-you';
  if (read.state === 'loading') return <section className="needs" data-testid={testid} data-state="loading" aria-busy="true"><h2 className="needs__title">Needs you</h2></section>;
  if (read.state === 'unreadable') {
    return (
      <section className="needs" data-testid={testid} data-state="unreadable">
        <h2 className="needs__title">Needs you</h2>
        <p className="needs__unread" role="status">Could not be read <button type="button" className="button button--ghost button--sm" onClick={() => { void load(); }}>Retry</button></p>
      </section>
    );
  }
  const failed = new Set(read.failed);
  const byKey = new Map(read.sources.map((s) => [s.key, s]));
  const waiting = NEED_SOURCES.filter((s) => failed.has(s.key) || (byKey.get(s.key)?.items.length ?? 0) > 0);
  const nothing = read.failed.length === 0 && waiting.length === 0;
  return (
    <section className={`needs${compact ? ' needs--compact' : ''}`} data-testid={testid} data-state={nothing ? 'nothing' : 'waiting'}>
      <h2 className="needs__title">Needs you</h2>
      {nothing ? <p className="needs__nothing" data-testid="needs-nothing">Nothing is waiting for you.</p> : null}
      {waiting.map((s) => {
        const source = byKey.get(s.key);
        const items = (source?.items ?? []).slice(0, compact ? 2 : undefined);
        return (
          <div key={s.key} className="needs__source" data-testid="needs-source" data-source={s.key} data-state={failed.has(s.key) ? 'failed' : 'ok'}>
            <h3 className="needs__source-title">
              {s.title}
              {failed.has(s.key) || source === undefined ? null : <span className="needs__count" data-testid="needs-count">{source.count}</span>}
            </h3>
            {failed.has(s.key)
              ? <p className="needs__unread" role="status">Could not be read</p>
              : <ul className="needs__items">{items.map((item) => <Item key={item.key} item={item} source={s.key} heading={s.title} />)}</ul>}
          </div>
        );
      })}
      {compact && !nothing ? <p className="needs__more"><Link href="/home" data-testid="needs-open-home">All that needs you</Link></p> : null}
    </section>
  );
}
