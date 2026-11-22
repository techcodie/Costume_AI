'use client';

/**
 * THE BELL (Update 5, Prompt 7): the real unread count, a panel of your
 * notifications newest first, and Mark all read. A new one arrives live (2c).
 * A count that could not be read shows no number — never a 0.
 */
import Link from 'next/link';

import { NeedsYou } from './NeedsYou';
import { useCallback, useEffect, useState } from 'react';

import { useEvents } from '../lib/use-events';

interface Item { id: string; kind: string; title: string; body: string; link: string | null; at: string; read: boolean }

export function NotificationBell(): React.ReactElement {
  const [count, setCount] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null | 'unread'>(null);

  const readCount = useCallback(async () => {
    const r = await fetch('/api/notifications/unread', { cache: 'no-store' }).catch(() => null);
    setCount(r !== null && r.ok ? ((await r.json()) as { count: number }).count : null);
  }, []);
  const readItems = useCallback(async () => {
    const r = await fetch('/api/notifications', { cache: 'no-store' }).catch(() => null);
    setItems(r !== null && r.ok ? ((await r.json()) as { items: Item[] }).items : 'unread');
  }, []);
  useEffect(() => { void readCount(); }, [readCount]);
  useEvents(['notification'], () => { void readCount(); if (open) void readItems(); });

  return (
    <div className="bell" data-testid="bell">
      <button type="button" className="bell__button" aria-expanded={open} aria-label={count === null ? 'Notifications' : `Notifications, ${count} unread`}
        data-testid="bell-button" onClick={() => { const next = !open; setOpen(next); if (next) void readItems(); }}>
        <span aria-hidden="true">🔔</span>
        {count !== null && count > 0 ? <span className="bell__count" data-testid="bell-count">{count}</span> : null}
      </button>
      {open ? (
        <div className="bell__panel" role="dialog" aria-label="Notifications" data-testid="bell-panel">
          <div className="bell__head">
            <b>Notifications</b>
            <button type="button" className="acct__link" data-testid="bell-mark-all" onClick={() => {
              void fetch('/api/notifications/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(() => { void readCount(); void readItems(); });
            }}>Mark all read</button>
          </div>
          {/* Update 5, Prompt 15d: the shorter Needs you, above the notifications. */}
          <NeedsYou compact />
          {items === null ? <p className="bell__hint">Reading…</p> : items === 'unread' ? <p className="bell__hint" role="alert">Your notifications could not be read.</p>
            : items.length === 0 ? <p className="bell__hint" data-testid="bell-empty">Nothing yet.</p> : (
              <ul className="bell__list">
                {items.map((n) => (
                  <li key={n.id} className={n.read ? 'bell__item' : 'bell__item is-unread'} data-testid="bell-item" data-notification={n.id}>
                    {n.link === null ? <b>{n.title}</b> : <Link href={n.link} onClick={() => setOpen(false)}><b>{n.title}</b></Link>}
                    {n.body === '' ? null : <span>{n.body}</span>}
                    <small>{new Date(n.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                  </li>
                ))}
              </ul>
            )}
          <p className="bell__foot"><Link href="/account/notifications" data-testid="bell-settings">Which ones are emailed to you</Link></p>
        </div>
      ) : null}
    </div>
  );
}
