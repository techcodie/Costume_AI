'use client';

/**
 * SHARED ACROSS STUDIOS (D15) — Update 5, Prompt 9. The panels each board gains
 * beside what it already shows of your own studio:
 *
 *   - Community: publish a freelancer from your list, and hire a published one
 *     from another studio (they are emailed; their address stays with their studio).
 *   - Marketplace: publish a listed piece, and enquire about another studio's.
 *   - Shop: published workshop catalogues, and Add to network; a workshop
 *     publishes its own pieces.
 *   - Moderation (`/admin/moderation`): the platform admins' queue.
 *
 * Only publishing makes something public. Every count is what the server holds.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { TALENT_CHANGED_EVENT } from '../lib/talent-events';
import { ReportPublic } from './ReportPublic';
import { AdminReason } from './admin/AdminReason';
import { W, useWordOf } from './site/Words';

type Json = Record<string, unknown>;

function useRead<T>(paths: string[]): { data: T[] | null; error: string | null; reload: () => Promise<void> } {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = paths.join('|');
  const reload = useCallback(async () => {
    try {
      const rs = await Promise.all(key.split('|').map((p) => fetch(p, { cache: 'no-store' })));
      const bad = rs.find((r) => !r.ok);
      if (bad !== undefined) { setError(((await bad.json().catch(() => ({}))) as { error?: string }).error ?? `The studio answered ${bad.status}.`); return; }
      setData(await Promise.all(rs.map((r) => r.json() as Promise<T>)));
      setError(null);
    } catch { setError('The studio could not be reached.'); }
  }, [key]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}

async function post(path: string, body?: unknown): Promise<{ ok: boolean; body: Json }> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { ok: r.ok, body: await r.json().catch(() => ({})) as Json };
  } catch { return { ok: false, body: { error: 'The studio could not be reached.' } }; }
}
const errorOf = (b: Json): string => (typeof b['error'] === 'string' ? b['error'] : 'That did not go through.');
const money = (minor: number | null, currency: string | null): string => (minor === null || currency === null ? 'Price on request'
  : new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(minor / 100));

/** 0168: a published listing also says where it stands with the platform's reviewers. */
interface Published { id: string; publicId: string; hidden: boolean; review?: 'pending' | 'approved' | 'rejected' }

/** Publish / Unpublish rows for your own items, with what an admin hid said plainly. */
function PublishRows({ kind, items, published, reload, label }: {
  kind: 'profile' | 'listing' | 'catalogue'; items: { id: string; title: string; can: boolean; why?: string }[]; published: Published[]; reload: () => Promise<void>; label: string;
}): React.ReactElement {
  const [problem, setProblem] = useState<string | null>(null);
  const base = kind === 'profile' ? '/api/talent' : kind === 'listing' ? '/api/market/listings' : '/api/library-items';
  const act = async (id: string, verb: 'publish' | 'unpublish'): Promise<void> => {
    const r = await post(`${base}/${encodeURIComponent(id)}/${verb}`);
    setProblem(r.ok ? null : errorOf(r.body));
    await reload();
  };
  return (
    <div data-testid={`publish-${kind}`}>
      {items.length === 0 ? <p className="know__hint">Nothing of yours to publish yet.</p> : (
        <ul className="gig__list">
          {items.map((i) => {
            const p = published.find((x) => x.id === i.id);
            return (
              <li key={i.id} data-testid="publish-row" data-item={i.id}
                data-state={p === undefined ? 'private' : p.hidden ? 'hidden' : p.review === 'pending' ? 'pending' : p.review === 'rejected' ? 'rejected' : 'published'}>
                <b>{i.title}</b>{' '}
                {p === undefined ? <small>Only your studio sees it.</small> : p.hidden ? <small>Taken down by the platform&rsquo;s moderators.</small>
                  : p.review === 'pending' ? <small data-testid="publish-pending">Waiting for the platform&rsquo;s review: other studios see it once it is approved.</small>
                    : p.review === 'rejected' ? <small>Not approved by the platform&rsquo;s reviewers.</small> : <small>Every studio sees it.</small>}{' '}
                {p === undefined
                  ? <button type="button" className="button button--ghost button--sm" disabled={!i.can} title={i.can ? undefined : i.why} onClick={() => { void act(i.id, 'publish'); }} data-testid="publish-go">Publish to every studio</button>
                  : <button type="button" className="button button--ghost button--sm" onClick={() => { void act(i.id, 'unpublish'); }} data-testid="publish-undo">Unpublish</button>}
                {!i.can && p === undefined && i.why !== undefined ? <small> {i.why}</small> : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className="know__hint">{label}</p>
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
    </div>
  );
}

/* ── community ── */

interface PublicProfile { id: string; name: string; role: string; headline: string; skills: string[]; rate: string; city: string; studio: string; mine: boolean }

export function CommunityShared(): React.ReactElement {
  const word = useWordOf();
  const { data, error, reload } = useRead<Json>(['/api/talent', '/api/published/profile', '/api/public-profiles']);
  // A person added on this page (Creative Talent) is listed here at once, not when the page is next opened.
  useEffect(() => {
    const again = (): void => { void reload(); };
    window.addEventListener(TALENT_CHANGED_EVENT, again);
    return () => window.removeEventListener(TALENT_CHANGED_EVENT, again);
  }, [reload]);
  if (error !== null) return <p className="prj__note" role="alert" data-testid="shared-unread">What is shared could not be read: {error}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading what is shared…</p>;
  const [own, mine, pub] = data as [{ talent: Json[] }, { published: Published[] }, { profiles: PublicProfile[] }];
  const others = pub.profiles.filter((p) => !p.mine);
  return (
    <div className="pub" data-testid="community-shared">
      <section className="know__panel" aria-label={word('community.shared', 'Shared with every studio')}>
        <h3 className="know__h"><W s="community.shared">Shared with every studio</W></h3>
        <PublishRows kind="profile" items={own.talent.map((t) => ({ id: String(t['id']), title: String(t['name']), can: true }))} published={mine.published} reload={reload}
          label="A published profile shows the name, craft, headline, skills, rate and city. Email and phone stay with your studio: other studios reach them through Hire." />
      </section>
      <section className="know__panel" aria-label="From other studios">
        <h3 className="know__h"><W s="community.shared">Freelancers from other studios</W> <span>{others.length}</span></h3>
        {others.length === 0 ? <p className="know__hint" data-testid="community-none">No other studio has published a freelancer yet.</p> : (
          <ul className="gig__grid">{others.map((p) => <ProfileCard key={p.id} p={p} />)}</ul>
        )}
      </section>
    </div>
  );
}

function ProfileCard({ p }: { p: PublicProfile }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const hire = async (): Promise<void> => {
    const r = await post(`/api/public-profiles/${encodeURIComponent(p.id)}/hire`, { message });
    if (!r.ok) { setSaid(errorOf(r.body)); return; }
    setSaid(r.body['mailed'] === true ? `Sent. ${p.name} was emailed, with replies coming to you.` : `Kept for ${p.studio}, but ${p.name} has no email on their studio's profile, so nobody was emailed.`);
    setOpen(false); setMessage('');
  };
  return (
    <li className="gig__card" data-testid="public-profile" data-profile={p.id}>
      <div className="gig__top"><span className="know__badge">{p.role.replace(/_/g, ' ')}</span><small>{p.studio}</small></div>
      <h3 className="gig__title">{p.name}</h3>
      {p.headline === '' ? null : <p className="gig__brief">{p.headline}</p>}
      <p className="gig__meta">{p.city === '' ? null : <span>{p.city}</span>}{p.rate === '' ? null : <span>{p.rate}</span>}</p>
      {p.skills.length === 0 ? null : <ul className="know__tags">{p.skills.map((s) => <li key={s}>{s}</li>)}</ul>}
      {open ? (
        <div>
          <textarea className="phx__input" rows={3} placeholder="What the work is, and when" value={message} onChange={(e) => setMessage(e.target.value)} data-testid="hire-message" />
          <button type="button" className="button button--primary button--sm" onClick={() => { void hire(); }} data-testid="hire-send">Send</button>
        </div>
      ) : (
        <div className="know__acts">
          <button type="button" className="button button--primary button--sm" onClick={() => setOpen(true)} data-testid="hire-open"><W s="community.shared">Hire</W></button>
          <ReportPublic kind="profile" id={p.id} />
        </div>
      )}
      {said === null ? null : <p className="know__hint" role="status" data-testid="hire-said">{said}</p>}
    </li>
  );
}

/* ── marketplace ── */

interface PublicListing {
  id: string; title: string; description: string; maker: string; priceMinor: number; currency: string; category: string; studio: string; mine: boolean;
  /** 0168 · rent or sell, and the city. */
  offer: 'rent' | 'sell'; city: string;
}

export function MarketShared(): React.ReactElement {
  const { data, error, reload } = useRead<Json>(['/api/market/listings', '/api/published/listing', '/api/market/public']);
  if (error !== null) return <p className="prj__note" role="alert" data-testid="shared-unread">What is shared could not be read: {error}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading what is shared…</p>;
  const [own, mine, pub] = data as [{ listings: Json[] }, { published: Published[] }, { listings: PublicListing[] }];
  const others = pub.listings.filter((l) => !l.mine);
  return (
    <div className="pub" data-testid="market-shared">
      <section className="know__panel" aria-label="Shared with every studio">
        <h3 className="know__h">Shared with every studio</h3>
        <PublishRows kind="listing" reload={reload} published={mine.published}
          items={own.listings.map((l) => ({ id: String(l['id']), title: String(l['title']), can: l['status'] === 'listed', why: 'List it first: only a listed piece is published.' }))}
          label="Enquiries from other studios arrive below, with who sent them. When the platform reviews new listings, a published piece waits for approval before other studios see it." />
      </section>
      <section className="know__panel" aria-label="From other studios">
        <h3 className="know__h">From other studios <span>{others.length}</span></h3>
        {others.length === 0 ? <p className="know__hint" data-testid="market-none">No other studio has published a piece yet.</p> : (
          <ul className="gig__grid">{others.map((l) => <ListingCard key={l.id} l={l} />)}</ul>
        )}
      </section>
      <Enquiries />
    </div>
  );
}

export function ListingCard({ l, linked = true }: { l: PublicListing; linked?: boolean }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'buy' | 'custom'>('buy');
  const [message, setMessage] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const enquire = async (): Promise<void> => {
    const r = await post(`/api/market/public/${encodeURIComponent(l.id)}/enquiries`, { kind, message });
    setSaid(r.ok ? `Sent to ${l.studio}. They see your name and email.` : errorOf(r.body));
    if (r.ok) { setOpen(false); setMessage(''); }
  };
  return (
    <li className="gig__card" data-testid="public-listing" data-listing={l.id}>
      <div className="gig__top"><span className="know__badge">{l.category}</span><small>{l.studio}</small></div>
      {/* 0168: opening a listing from another studio is a view, which its seller's and sir's Marketplace count. */}
      <h3 className="gig__title">{linked ? <Link href={`/marketplace/shared/${encodeURIComponent(l.id)}`} data-testid="public-listing-open">{l.title}</Link> : l.title}</h3>
      <p className="gig__meta"><span>{money(l.priceMinor, l.currency)}{l.offer === 'rent' ? ' / day' : ''}</span>
        <span data-testid="public-listing-offer">{l.offer === 'rent' ? 'For rent' : 'For sale'}</span>
        {l.city === '' ? null : <span>{l.city}</span>}{l.maker === '' ? null : <span>{l.maker}</span>}</p>
      {l.description === '' ? null : <p className="gig__brief">{l.description}</p>}
      {open ? (
        <div>
          <select className="phx__input" value={kind} onChange={(e) => setKind(e.target.value === 'custom' ? 'custom' : 'buy')} aria-label="What you want" data-testid="enquire-kind">
            <option value="buy">Buy this piece</option><option value="custom">Something made like it</option>
          </select>
          <textarea className="phx__input" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="enquire-message" />
          <button type="button" className="button button--primary button--sm" onClick={() => { void enquire(); }} data-testid="enquire-send">Send</button>
        </div>
      ) : (
        <div className="know__acts">
          <button type="button" className="button button--primary button--sm" onClick={() => setOpen(true)} data-testid="enquire-open">Enquire</button>
          <ReportPublic kind="listing" id={l.id} />
        </div>
      )}
      {said === null ? null : <p className="know__hint" role="status" data-testid="enquire-said">{said}</p>}
    </li>
  );
}

function Enquiries(): React.ReactElement {
  const { data, error, reload } = useRead<{ enquiries: { id: string; listingTitle: string; kind: string; message: string; contactName: string; contactEmail: string; status: string; sent: boolean }[] }>(['/api/market/public-enquiries']);
  if (error !== null) return <p className="prj__note" role="alert">Enquiries could not be read: {error}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading enquiries…</p>;
  const all = data[0]?.enquiries ?? [];
  const received = all.filter((e) => !e.sent);
  const sent = all.filter((e) => e.sent);
  return (
    <section className="know__panel" aria-label="Enquiries between studios" data-testid="public-enquiries">
      <h3 className="know__h">Enquiries from other studios <span>{received.length}</span></h3>
      {received.length === 0 ? <p className="know__hint">None yet.</p> : (
        <ul className="gig__list">
          {received.map((e) => (
            <li key={e.id} data-testid="public-enquiry" data-status={e.status}>
              <b>{e.listingTitle}</b> · {e.kind === 'buy' ? 'to buy' : 'made like it'} · {e.contactName} ({e.contactEmail}) <small>{e.status}</small>
              <p>{e.message}</p>
              {e.status === 'closed' ? null : (
                <button type="button" className="button button--ghost button--sm" onClick={() => { void post(`/api/market/public-enquiries/${encodeURIComponent(e.id)}/status`, { status: e.status === 'new' ? 'replied' : 'closed' }).then(() => reload()); }} data-testid="public-enquiry-next">
                  {e.status === 'new' ? 'Mark as replied' : 'Close'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3 className="know__h">Enquiries you sent <span>{sent.length}</span></h3>
      {sent.length === 0 ? <p className="know__hint">None yet.</p> : <ul className="gig__list">{sent.map((e) => <li key={e.id} data-testid="public-enquiry-sent"><b>{e.listingTitle}</b> <small>{e.status}</small></li>)}</ul>}
    </section>
  );
}

/* ── shop ── */

interface PublicPiece { id: string; itemId: string | null; name: string; description: string; priceMinor: number | null; currency: string | null; workshop: string; city: string; mine: boolean }

export function ShopShared({ workshop }: { workshop: boolean }): React.ReactElement {
  const { data, error, reload } = useRead<Json>(['/api/shop/public', '/api/published/catalogue']);
  const [said, setSaid] = useState<Record<string, string>>({});
  const pieces = useWorkPieces(workshop);
  if (error !== null) return <p className="prj__note" role="alert" data-testid="shared-unread">Published catalogues could not be read: {error}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading published catalogues…</p>;
  const [pub, mine] = data as [{ items: PublicPiece[] }, { published: Published[] }];
  const others = pub.items.filter((i) => !i.mine);
  const add = async (p: PublicPiece): Promise<void> => {
    const r = await post(`/api/shop/public/${encodeURIComponent(p.id)}/network`);
    setSaid((s) => ({ ...s, [p.id]: r.ok ? (r.body['added'] === true ? `${p.workshop} is in your network now: order through it there.` : `${p.workshop} was already in your network.`) : errorOf(r.body) }));
  };
  return (
    <div className="pub" data-testid="shop-shared">
      {workshop ? (
        <section className="know__panel" aria-label="Your published pieces">
          <h3 className="know__h"><W s="shop.shared">Your workshop&rsquo;s published pieces</W> <span>{mine.published.length}</span></h3>
          {pieces === 'unread' ? <p className="prj__note" role="alert">Your workshop&rsquo;s pieces could not be read.</p> : null}
          <PublishRows kind="catalogue" reload={reload} published={mine.published}
            items={(pieces === 'unread' || pieces === null ? [] : pieces).map((i) => ({ id: i.id, title: i.title, can: true }))}
            label="A published piece shows its name, description, price and your workshop's name and city." />
        </section>
      ) : null}
      <section className="know__panel" aria-label="Published workshops">
        <h3 className="know__h"><W s="shop.shared">From workshops on Costume AI</W> <span>{others.length}</span></h3>
        {others.length === 0 ? <p className="know__hint" data-testid="shop-none">No workshop has published a piece yet.</p> : (
          <ul className="gig__grid">
            {others.map((p) => (
              <li key={p.id} className="gig__card" data-testid="public-piece" data-piece={p.id}>
                <div className="gig__top"><span className="know__badge">{p.workshop}</span><small>{p.city}</small></div>
                <h3 className="gig__title">{p.name}</h3>
                <p className="gig__meta"><span>{money(p.priceMinor, p.currency)}</span></p>
                {p.description === '' ? null : <p className="gig__brief">{p.description}</p>}
                <div className="know__acts">
                  <button type="button" className="button button--primary button--sm" onClick={() => { void add(p); }} data-testid="piece-network">Add {p.workshop} to your network</button>
                  <ReportPublic kind="catalogue" id={p.id} />
                </div>
                {said[p.id] === undefined ? null : <p className="know__hint" role="status" data-testid="piece-said">{said[p.id]}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="know__hint"><W s="shop.shared">Ordering from a workshop goes through your network: add it first.</W></p>
      </section>
    </div>
  );
}

/** A workshop's own pieces, to publish (GET /v1/shop/own-pieces). Null while reading. */
function useWorkPieces(on: boolean): { id: string; title: string }[] | 'unread' | null {
  const [pieces, setPieces] = useState<{ id: string; title: string }[] | 'unread' | null>(null);
  useEffect(() => {
    if (!on) return;
    void fetch('/api/shop/own-pieces', { cache: 'no-store' })
      .then(async (r) => (r.ok ? setPieces(((await r.json()) as { items: { id: string; title: string }[] }).items) : setPieces('unread')))
      .catch(() => setPieces('unread'));
  }, [on]);
  return pieces;
}

/* ── moderation ── */

interface Report { id: string; kind: string; targetId: string; reason: string; note: string; at: string; reporter: string; title: string; poster: string; reports: number }

export function ModerationQueue(): React.ReactElement {
  const { data, error, reload } = useRead<{ reports: Report[] }>(['/api/admin/moderation']);
  const [problem, setProblem] = useState<string | null>(null);
  /* Prompt 16: every moderation action carries a reason, kept in the audit log. */
  const [reason, setReason] = useState('');
  if (error !== null) return <p className="prj__note" role="alert" data-testid="moderation-refused">{error}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading reports…</p>;
  const reports = data[0]?.reports ?? [];
  const act = async (path: string, body?: unknown): Promise<void> => {
    const r = await post(path, body);
    setProblem(r.ok ? null : errorOf(r.body));
    await reload();
  };
  return (
    <div className="pub" data-testid="moderation">
      <AdminReason value={reason} onChange={setReason} id="moderation-reason" />
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      {reports.length === 0 ? <p className="know__hint" data-testid="moderation-empty">No open reports.</p> : (
        <ul className="gig__list">
          {reports.map((r) => (
            <li key={r.id} data-testid="moderation-report" data-report={r.id} data-target={r.targetId}>
              <b>{r.title}</b> <small>{r.kind} by {r.poster}</small>
              <p>{r.reason}{r.note === '' ? '' : `: ${r.note}`} — reported by {r.reporter}{r.reports > 1 ? ` (${r.reports} reports)` : ''}</p>
              <div className="know__acts">
                <button type="button" className="button button--primary button--sm" onClick={() => { void act('/api/admin/moderation/hide', { kind: r.kind, id: r.targetId, reason }); }} data-testid="moderation-hide">Take it down everywhere</button>
                <button type="button" className="button button--ghost button--sm" onClick={() => { void act(`/api/admin/moderation/${encodeURIComponent(r.id)}/dismiss`, { reason }); }} data-testid="moderation-dismiss">Dismiss</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
