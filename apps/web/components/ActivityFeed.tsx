/**
 * A PRODUCTION'S ACTIVITY (Update 5, Prompt 15e; D55): what changed, who
 * changed it, and when — newest first, filtered by person and by kind, updated
 * live when a change commits.
 *
 * The filters live in the URL (`?person=&kind=`, 15g), so Back returns to the
 * same view and a filtered feed can be shared as a link. People and kinds are
 * read from the log itself, never typed.
 *
 * Each row keeps the summary written at the time. Its chip opens the record;
 * a record that was deleted shows "<Noun> removed" in place of the link, and
 * the summary stays as it was.
 */
'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { ENTITY_KINDS, isEntityKey, nounFor, type EntityKey } from '../lib/entities';
import { formatDateTime } from '../lib/sizes';
import { useEvents } from '../lib/use-events';
import { EntityChip } from './EntityChip';

interface ActivityRow {
  id: string; verb: string; kind: string; identity: string; summary: string; at: string;
  removed: boolean; label: string | null; parent: string | null; actor: { id: string; name: string | null };
}
interface Feed { events: ActivityRow[]; next: string | null; people: { id: string; name: string }[] }
type Read = { state: 'loading' } | { state: 'unreadable' } | { state: 'ok'; feed: Feed };

/** One production's feed, or — with no production (Prompt 16a: the control room's Activity tab) — the whole studio's. */
export function ActivityFeed({ projectId }: { projectId?: string | undefined }): React.ReactElement {
  const params = useSearchParams();
  const pathname = usePathname();
  /*
   * THE FILTERS ARE STATE HERE, AND THE URL FOLLOWS THEM (after the merge, 23 November 2026).
   *
   * The feed is filtered by this component's own read, so a filter needs no page from
   * the server. It asked for one (`router.replace`), and in a production build React
   * could leave that navigation waiting with nothing left to wake it: the URL kept its
   * old filter and the controlled select snapped back (activity-feed.spec, three runs of
   * three). As CharacterProfile does (Prompt 15g), the browser's own replaceState writes
   * the choice, and Next's router follows it. Replace, never push: a filter refines this place.
   */
  const [person, setPerson] = useState(params.get('person') ?? '');
  const [kind, setKind] = useState(params.get('kind') ?? '');
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [more, setMore] = useState<ActivityRow[]>([]);
  const [next, setNext] = useState<string | null>(null);

  const query = useCallback((before: string | null): string => {
    const q = new URLSearchParams();
    if (person !== '') q.set('person', person);
    if (kind !== '') q.set('kind', kind);
    if (before !== null) q.set('before', before);
    const s = q.toString();
    const base = projectId === undefined ? '/api/activity-log' : `/api/activity-feed/${encodeURIComponent(projectId)}`;
    return `${base}${s === '' ? '' : `?${s}`}`;
  }, [projectId, person, kind]);

  const load = useCallback(async () => {
    try {
      const r = await fetch(query(null), { cache: 'no-store' });
      if (!r.ok) { setRead({ state: 'unreadable' }); return; }
      const feed = await r.json() as Feed;
      setRead({ state: 'ok', feed });
      setMore([]);
      setNext(feed.next);
    } catch {
      setRead({ state: 'unreadable' });
    }
  }, [query]);

  useEffect(() => { void load(); }, [load]);
  useEvents(['activity'], () => { void load(); });

  const setFilter = (key: 'person' | 'kind', value: string): void => {
    if (key === 'person') setPerson(value); else setKind(value);
    // The address as it is now: the control room keeps its own `?tab=` in it the same way.
    const q = new URLSearchParams(window.location.search);
    if (value === '') q.delete(key); else q.set(key, value);
    const s = q.toString();
    window.history.replaceState(null, '', s === '' ? pathname : `${pathname}?${s}`);
  };

  const loadMore = async (): Promise<void> => {
    if (next === null) return;
    const r = await fetch(query(next), { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) return;
    const feed = await r.json() as Feed;
    setMore((m) => [...m, ...feed.events]);
    setNext(feed.next);
  };

  if (read.state === 'loading') return <section className="actv" data-testid="activity" data-state="loading" aria-busy="true">Reading what changed…</section>;
  if (read.state === 'unreadable') {
    return (
      <section className="actv" data-testid="activity" data-state="unreadable">
        <p role="status">Could not be read <button type="button" className="button button--ghost button--sm" onClick={() => { void load(); }}>Retry</button></p>
      </section>
    );
  }
  const rows = [...read.feed.events, ...more];
  const kinds = (Object.keys(ENTITY_KINDS) as EntityKey[]);
  return (
    <section className="actv" data-testid="activity" data-state="ok">
      <div className="actv__filters">
        <label>
          <span>Person</span>
          <select value={person} onChange={(e) => setFilter('person', e.target.value)} data-testid="activity-person">
            <option value="">Everyone</option>
            {read.feed.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>
          <span>Kind</span>
          <select value={kind} onChange={(e) => setFilter('kind', e.target.value)} data-testid="activity-kind">
            <option value="">Every kind</option>
            {kinds.map((k) => <option key={k} value={k}>{nounFor(k, 2)}</option>)}
          </select>
        </label>
      </div>
      {rows.length === 0 ? <p className="actv__none" data-testid="activity-none">Nothing has changed here yet{person !== '' || kind !== '' ? ' that matches these filters' : ''}.</p> : (
        <ol className="actv__list">
          {rows.map((row) => {
            const k = isEntityKey(row.kind) ? row.kind as EntityKey : null;
            return (
              <li key={row.id} className="actv__row" data-testid="activity-row" data-event={row.id} data-kind={row.kind} data-identity={row.identity}>
                <time className="actv__at" dateTime={row.at}>{formatDateTime(row.at)}</time>
                <span className="actv__who">{row.actor.name ?? 'Someone'}</span>
                <span className="actv__summary">{row.summary}</span>
                {k === null ? null : (
                  <EntityChip kind={k} identity={row.identity} removed={row.removed}
                    label={row.removed ? undefined : (row.label ?? nounFor(k))} parent={row.parent} testid="activity-chip" />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {next === null ? null : <button type="button" className="button button--ghost button--sm" onClick={() => { void loadMore(); }} data-testid="activity-more">Show earlier</button>}
    </section>
  );
}
