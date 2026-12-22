'use client';

/**
 * What opens from the teacher's bar when it is CLICKED: his Costume AI Research box (`COMPOSER2`) and the four small
 * panels under the top bar (`UPH`). Markup and classes are his, with the sv- prefix (scripts/studio-css.mts); every
 * destination and figure is the app's own.
 *
 * The frame (StudioShell.tsx) fetches this file after the page has loaded, when the browser is idle, or at once when
 * one of these is asked for: no first screen draws them. What opens on HOVER (his dropdown and Register panel) is in
 * StudioMenuPanel.tsx and comes with the frame, so a dropdown never waits for code.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import type { CareContacts } from '../../lib/care';
import { OPEN_HELP_EVENT } from '../HelpPanel';
import { NeedsYou } from '../NeedsYou';
import { ENTITY_KINDS, hrefFor, isEntityKey, nounFor, type EntityKey } from '../../lib/entities';
import { SV_COLOUR, studioSearchable } from '../../lib/studio';
import { StudioIcon, WhatsAppIcon } from './StudioIcon';

/* His Costume AI Research box: its own file, every button doing its job (./ResearchComposer.tsx). */
export { ResearchComposer } from './ResearchComposer';

/** His search panel: menus and subjects, filtered as you type. Each result opens its page. */
interface Found { key: string; label: string; noun: string; href: string }
interface SearchBody { groups?: { kind: string; items: { kind: string; id: string; label: string; parent: string | null }[] }[] }

/** A record's row, its link built by the entity registry as the ⌘K palette builds it. Null when the registry refuses it. */
function foundOf(item: { kind: string; id: string; label: string; parent: string | null }): Found | null {
  if (!isEntityKey(item.kind)) return null;
  const kind = item.kind as EntityKey;
  try {
    const href = hrefFor(kind, item.id, item.parent === null || ENTITY_KINDS[kind].parent === undefined ? {} : { parent: item.parent });
    return { key: `${kind}:${item.id}`, label: item.label, noun: nounFor(kind), href };
  } catch {
    return null;
  }
}

/**
 * His search box. His words promise "menus, subjects, projects and people": the menus and subjects are his
 * own lists, and from two letters on the studio's records come from the server (GET /v1/search, the same
 * answer the ⌘K palette shows), each a link to its page.
 */
export function SearchPanel({ onClose }: { onClose: () => void }): React.ReactElement {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[] | 'loading' | 'failed'>([]);
  const asked = useRef(0);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => box.current?.focus({ preventScroll: true }), 30); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setFound([]); return undefined; }
    const ticket = asked.current + 1;
    asked.current = ticket;
    const t = setTimeout(() => {
      setFound('loading');
      void fetch(`/api/search?q=${encodeURIComponent(query)}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() as Promise<SearchBody> : Promise.reject(new Error('search'))))
        .then((body) => {
          if (asked.current !== ticket) return;
          setFound((body.groups ?? []).flatMap((g) => g.items).map(foundOf).filter((x): x is Found => x !== null).slice(0, 8));
        })
        .catch(() => { if (asked.current === ticket) setFound('failed'); });
    }, 150);
    return () => clearTimeout(t);
  }, [q]);
  const all = studioSearchable();
  const hits = all.filter((x) => q === '' || x.label.toLowerCase().includes(q.toLowerCase())).slice(0, 7);
  const records = Array.isArray(found) ? found : [];
  return (
    <>
      <button type="button" className="sv-x" data-uclose="" aria-label="Close" onClick={onClose}><StudioIcon n="close" s={14} /></button>
      <h5>Search</h5>
      <p>Menus, subjects, projects and people.</p>
      <label htmlFor="sv-sq" style={{ marginTop: 0 }}>Type to search</label>
      <input id="sv-sq" ref={box} data-sq="" placeholder="e.g. measurements, tailor, budget…" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} data-testid="studio-search-input" />
      <div data-sres="" style={{ marginTop: 8 }} aria-live="polite">
        {hits.length === 0 && records.length === 0 && found !== 'loading' ? <p>No matches</p> : null}
        {hits.map((x) => (
          <Link key={`${x.group}-${x.label}`} href={x.href} className="sv-ur sv-a" data-uact={`Search → ${x.label}`} onClick={onClose} data-testid="studio-search-hit">
            <span className="sv-tile" style={{ '--sv-c': x.c } as React.CSSProperties}><StudioIcon n={x.icon} s={16} /></span>
            <span><b>{x.label}</b><small>{x.group}</small></span>
          </Link>
        ))}
        {records.map((r) => (
          <Link key={r.key} href={r.href} className="sv-ur sv-a" data-uact={`Search → ${r.label}`} onClick={onClose} data-testid="studio-search-record" data-record={r.key}>
            <span className="sv-tile"><StudioIcon n="search" s={16} /></span>
            <span><b>{r.label}</b><small>{r.noun}</small></span>
          </Link>
        ))}
        {found === 'loading' ? <p data-testid="studio-search-loading">Searching the studio…</p> : null}
        {found === 'failed' ? <p data-testid="studio-search-failed">The studio&apos;s records could not be searched just now. Menus and subjects are above.</p> : null}
      </div>
    </>
  );
}

interface Note { id: string; kind: string; title: string; body: string; link: string | null; at: string; read: boolean }

const ago = (iso: string): string => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return h < 48 ? 'Yesterday' : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** His notifications panel, holding the studio's real notifications. */
export function BellPanel({ unread, onClose, onRead }: { unread: number | null; onClose: () => void; onRead: () => void }): React.ReactElement {
  const [items, setItems] = useState<Note[] | null | 'unread'>(null);
  useEffect(() => {
    void fetch('/api/notifications', { cache: 'no-store' }).catch(() => null)
      .then(async (r) => setItems(r !== null && r !== undefined && r.ok ? ((await r.json()) as { items: Note[] }).items : 'unread'));
  }, []);
  return (
    <div data-testid="bell-panel" role="dialog" aria-label="Notifications">
      <button type="button" className="sv-x" data-uclose="" aria-label="Close" onClick={onClose}><StudioIcon n="close" s={14} /></button>
      <h5>Notifications</h5>
      <p>
        {unread === null ? 'Your notifications' : `${unread} unread`}
        {' · '}
        <button type="button" className="sv-l" data-testid="bell-mark-all" onClick={() => {
          void fetch('/api/notifications/read', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
            .then(() => { onRead(); setItems((was) => (Array.isArray(was) ? was.map((n) => ({ ...n, read: true })) : was)); });
        }}>Mark all read</button>
      </p>
      {/* What needs you — sir's "tasks pending" — above the notifications, as the bell before his held it. */}
      <NeedsYou compact />
      {items === null ? <p>Reading…</p> : items === 'unread' ? <p role="alert">Your notifications could not be read.</p>
        : items.length === 0 ? <p data-testid="bell-empty">Nothing yet.</p> : items.slice(0, 8).map((n) => {
          const inner = (
            <>
              <span className="sv-tile" style={{ '--sv-c': n.read ? SV_COLOUR.readNote : SV_COLOUR.unreadNote } as React.CSSProperties}><StudioIcon n="bell" s={16} /></span>
              <span><b>{n.title}</b>{n.body === '' ? null : <small>{n.body}</small>}</span>
              <span className="sv-cnt">{ago(n.at)}</span>
            </>
          );
          return n.link === null
            ? <div key={n.id} className="sv-ur" data-testid="bell-item" data-notification={n.id}>{inner}</div>
            : <Link key={n.id} href={n.link} className="sv-ur sv-a" onClick={onClose} data-testid="bell-item" data-notification={n.id}>{inner}</Link>;
        })}
      <Link href="/account/notifications" className="sv-ur sv-a" onClick={onClose} data-testid="bell-settings">
        <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.settings } as React.CSSProperties}><StudioIcon n="cog" s={16} /></span>
        <span><b>Which ones are emailed to you</b><small>Notification settings</small></span>
      </Link>
    </div>
  );
}

const waHref = (phone: string): string => `https://wa.me/${phone.replace(/[^0-9]/g, '')}`;

/** His "How can we help?", with the help addresses the studio has set (Platform settings → Customer care). */
export function SupportPanel({ care, hasHelp, onClose, onChat, onSoon }: {
  care: CareContacts | null;
  /** This page has a guide: "Help centre" opens its Help, where a hidden guide comes back. */
  hasHelp: boolean;
  onClose: () => void;
  onChat: () => void;
  onSoon: (what: string) => void;
}): React.ReactElement {
  return (
    <div data-testid="support-panel">
      <button type="button" className="sv-x" data-uclose="" aria-label="Close" onClick={onClose}><StudioIcon n="close" s={14} /></button>
      <h5>How can we help?</h5>
      <p>{care === null ? 'The help addresses could not be read.' : care.hours}</p>
      <button type="button" className="sv-ur" data-uact="Chat with us" onClick={onChat}>
        <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.whatsapp } as React.CSSProperties}><StudioIcon n="chat" s={16} /></span>
        <span><b>Chat with us</b><small>Start a live chat</small></span>
      </button>
      {care?.phone == null ? null : (
        <a className="sv-ur sv-a" href={waHref(care.phone)} target="_blank" rel="noopener noreferrer" data-uact="WhatsApp" data-testid="support-whatsapp">
          <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.whatsapp } as React.CSSProperties}><WhatsAppIcon s={17} /></span>
          <span><b>WhatsApp · {care.phone}</b><small>Message or call us</small></span>
        </a>
      )}
      {care === null ? null : (
        <a className="sv-ur sv-a" href={`mailto:${care.emailSoftware}`} data-uact="Email" data-testid="support-email">
          <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.whatsapp } as React.CSSProperties}><StudioIcon n="send" s={16} /></span>
          <span><b>Email</b><small>{care.emailSoftware}</small></span>
        </a>
      )}
      {/* Customer care's call form (0124), which takes his 15-minute slot since 0152; the person's requests and the team's answers are under it. */}
      <a className="sv-ur sv-a" href="/care?call=1#call" data-uact="Schedule a call" data-testid="support-schedule-call" onClick={onClose}>
        <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.whatsapp } as React.CSSProperties}><StudioIcon n="cal" s={16} /></span>
        <span><b>Schedule a call</b><small>Pick a 15-minute slot</small></span>
      </a>
      {hasHelp ? (
        <button type="button" className="sv-ur" data-uact="Help centre" data-testid="support-help-centre"
          onClick={() => { onClose(); window.dispatchEvent(new Event(OPEN_HELP_EVENT)); }}>
          <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.whatsapp } as React.CSSProperties}><StudioIcon n="book" s={16} /></span>
          <span><b>Help centre</b><small>Guides and videos</small></span>
        </button>
      ) : (
        <Link href="/care" className="sv-ur sv-a" data-uact="Help centre" onClick={onClose} data-testid="support-help-centre">
          <span className="sv-tile" style={{ '--sv-c': SV_COLOUR.whatsapp } as React.CSSProperties}><StudioIcon n="book" s={16} /></span>
          <span><b>Help centre</b><small>Guides and videos</small></span>
        </Link>
      )}
    </div>
  );
}

/** His quick "Post a lead". It opens Freelance gigs' full form already holding what was typed here, to finish and post. */
export function LeadPanel({ onClose, onPost }: { onClose: () => void; onPost: (href: string) => void }): React.ReactElement {
  const [kind, setKind] = useState<'real' | 'wish'>('real');
  const [need, setNeed] = useState('Tailor');
  const [budget, setBudget] = useState('');
  const [note, setNote] = useState('');
  return (
    <div data-testid="lead-panel">
      <button type="button" className="sv-x" data-uclose="" aria-label="Close" onClick={onClose}><StudioIcon n="close" s={14} /></button>
      <h5>Post a lead</h5>
      <p>Freelancers, tailors and studios see it instantly.</p>
      <label>Type</label>
      <div className="sv-lq-seg">
        <button type="button" className={kind === 'real' ? 'sv-on' : undefined} data-lqt="real" onClick={() => setKind('real')}>Real requirement</button>
        <button type="button" className={kind === 'wish' ? 'sv-on' : undefined} data-lqt="wish" onClick={() => setKind('wish')}>Wish list</button>
      </div>
      <label htmlFor="sv-lq-need">What do you need?</label>
      <select id="sv-lq-need" value={need} onChange={(e) => setNeed(e.target.value)}><option>Tailor</option><option>Embroidery artist</option><option>Pattern maker</option><option>Stylist</option><option>Illustrator</option></select>
      <label htmlFor="sv-lq-budget">Budget (₹)</label>
      <input id="sv-lq-budget" placeholder="e.g. 25,000" value={budget} onChange={(e) => setBudget(e.target.value)} />
      <label htmlFor="sv-lq-note">Short note</label>
      <textarea id="sv-lq-note" rows={2} placeholder="Period, quantity, deadline…" value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="button" className="sv-post" data-upost="" onClick={() => onPost(`/gigs?post=1&${new URLSearchParams({ need, budget, note, kind }).toString()}`)} data-testid="care-strip-post">Post lead <StudioIcon n="arrowr" s={14} /></button>
    </div>
  );
}
