'use client';

/**
 * TAILOR REQUESTS AS SIR DREW IT ON 7 DECEMBER: Directory, Catalogues, Send
 * requests and Track orders. The directory is the studio's own tailoring
 * workshops as cards — initials, name, city, speciality, online, rating and
 * orders — with a search and a city filter; a card opens the workshop's page
 * (/vendors/<id>), where every tab he draws for a workshop already lives.
 *
 * Every figure is a record (0177's /v1/tailor-directory): a rating is the
 * average of the studio's own reviews and says how many; "orders" counts the
 * purchase orders placed with that workshop; "online" is the workshop's own
 * desk account seen in the last five minutes. A workshop with none of these
 * says "New to your network", as his card does. A standing the studio set is
 * shown in the studio's words: Preferred, or Do not use.
 *
 * "Send requests" lists what was sent to workshops, newest first, and opens
 * the app's request form ("New request"), which also takes the deep links
 * the rest of the app makes (`?new=1`, `&vendorId=`, `&like=`, `&change=`).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { hrefFor } from '../../lib/entities';
import { REQUEST_KIND_LABEL, agoOf, initialsOf, people, rupees, workshopHash } from '../../lib/people';
import { StudioIcon } from '../studio/StudioIcon';

export type TailorPill = 'dir' | 'cats' | 'req' | 'trk';

interface Workshop { id: string; name: string; city: string | null; speciality: string | null; standing: string; rating: number | null; reviews: number; orders: number; online: boolean }
interface Piece { id: string; vendorId: string; vendorName: string; title: string; category: string | null; priceMinor: number | null; currency: string | null; imageUrl: string | null }
interface Sent { id: string; kind: string; subject: string; status: string; vendorId: string; vendorName: string; projectTitle: string; at: string | null }
interface Order { id: string; reference: string; title: string; status: string; vendorId: string; vendorName: string; projectTitle: string; dueOn: string | null; currency: string; totalMinor: number; lines: number }
interface Shipment { id: string; title: string; status: string; vendorId: string; vendorName: string; courier: string | null; trackingRef: string | null; dueOn: string | null; deliveredOn: string | null; projectTitle: string }

const PILLS: readonly { k: TailorPill; label: string; icon: 'users' | 'layers' | 'send' | 'truck' }[] = [
  { k: 'dir', label: 'Directory', icon: 'users' },
  { k: 'cats', label: 'Catalogues', icon: 'layers' },
  { k: 'req', label: 'Send requests', icon: 'send' },
  { k: 'trk', label: 'Track orders', icon: 'truck' },
];
const STATUS_LABEL: Readonly<Record<string, string>> = {
  new: 'New', in_progress: 'In progress', quoted: 'Quoted', done: 'Done',
  draft: 'Draft', sent: 'Sent', accepted: 'Accepted', ready: 'Ready', delivered: 'Delivered', cancelled: 'Cancelled',
};
const label = (s: string): string => STATUS_LABEL[s] ?? s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** His `stars(n)`: five stars, whole and half filled. */
function Stars({ n }: { n: number }): React.ReactElement {
  const r = Math.round(n * 2) / 2;
  return <>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= r ? 'sv-on' : i - 0.5 === r ? 'sv-half' : undefined}>★</i>)}</>;
}

export function TailorStudio({ pill, compose }: {
  pill: TailorPill;
  /** The app's request form and inbox, shown under "Send requests" when a request is being written (`?new=1` and the deep links). */
  compose: React.ReactNode | null;
}): React.ReactElement {
  const router = useRouter();
  const [workshops, setWorkshops] = useState<Workshop[] | null>(null);
  const [pieces, setPieces] = useState<Piece[] | null>(null);
  const [activity, setActivity] = useState<{ sent: Sent[]; orders: Order[]; shipments: Shipment[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    void (async () => {
      if (pill === 'dir' && workshops === null) {
        const r = await people<{ workshops: Workshop[] }>('GET', '/api/tailor-directory');
        if (live) { if (r.ok) setWorkshops(r.value.workshops); else setFailed(r.error); }
      }
      if (pill === 'cats' && pieces === null) {
        const r = await people<{ pieces: Piece[] }>('GET', '/api/tailor-directory/catalogues');
        if (live) { if (r.ok) setPieces(r.value.pieces); else setFailed(r.error); }
      }
      if ((pill === 'req' || pill === 'trk') && activity === null) {
        const r = await people<{ sent: Sent[]; orders: Order[]; shipments: Shipment[] }>('GET', '/api/tailor-directory/activity');
        if (live) { if (r.ok) setActivity(r.value); else setFailed(r.error); }
      }
    })();
    return () => { live = false; };
  }, [pill, workshops, pieces, activity]);

  const cities = useMemo(() => [...new Set((workshops ?? []).map((w) => w.city).filter((c): c is string => c !== null))].sort((a, b) => a.localeCompare(b)), [workshops]);
  const listed = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (workshops ?? []).filter((w) => (term === '' || `${w.name}${w.city ?? ''}${w.speciality ?? ''}`.toLowerCase().includes(term)) && (city === '' || w.city === city));
  }, [workshops, q, city]);

  const go = (k: TailorPill): void => router.push(k === 'dir' ? '/tailor-requests' : `/tailor-requests?pill=${k}`);
  const hydrated = pill === 'dir' ? workshops !== null : pill === 'cats' ? pieces !== null : activity !== null || compose !== null;

  return (
    <div className="sv-tn-body" data-testid="s7-tailor" data-pill={pill} data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="sv-tn-bar">
        {/* No heading: the page's head line above already says Tailor Requests, and a page names itself once (the client, 20 December). */}
        <div><p>Find tailors, see catalogues and send them designs, measurements and orders.</p></div>
        <div className="sv-tn-pills">
          {PILLS.map((p) => (
            <button key={p.k} type="button" className={pill === p.k ? 'sv-on' : undefined} aria-pressed={pill === p.k} onClick={() => go(p.k)} data-testid="s7-tailor-pill" data-pill={p.k}>
              <StudioIcon n={p.icon} s={14} sw={1.9} />{p.label}
            </button>
          ))}
        </div>
      </div>
      {failed !== null ? <div className="sv-tn-e" role="alert"><b>This could not be read.</b><span>{failed}</span></div> : null}

      {pill === 'dir' ? (
        <>
          <div className="sv-tn-fl">
            <label className="sv-tn-s"><StudioIcon n="search" s={15} sw={2} /><input placeholder="Search tailors, cities or skills…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tailors" data-testid="s7-tailor-search" /></label>
            <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="City" data-testid="s7-tailor-city">
              <option value="">All cities</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="sv-tn-grid">
            {workshops !== null && listed.length === 0 ? (
              <div className="sv-tn-e" data-testid="s7-tailor-none">
                {workshops.length === 0 ? <><b>No tailoring workshops yet.</b><span>Add a workshop under <Link href="/vendors">Tailor Network</Link>, and it is listed here.</span></> : 'No tailors match.'}
              </div>
            ) : null}
            {listed.map((w) => (
              <article key={w.id} className="sv-tn-tc" role="link" tabIndex={0} onClick={() => router.push(hrefFor('vendor', w.id))}
                onKeyDown={(e) => { if (e.key === 'Enter') router.push(hrefFor('vendor', w.id)); }}
                data-testid="s7-tailor-card" data-vendor={w.id} aria-label={w.name}>
                <div className="sv-tn-av" style={{ background: `hsl(${workshopHash(w.name) % 360} 32% 30%)` }}>{initialsOf(w.name)}</div>
                <div className="sv-tn-tb">
                  <h3>{w.name}</h3>
                  <p>{w.city ?? 'City not given'}{w.online ? <> · <span className="sv-on" title="The workshop's own account was seen in the last five minutes">● online</span></> : null}</p>
                  {w.speciality === null ? null : <small>{w.speciality}</small>}
                  <div className="sv-tn-ts">
                    {w.rating === null ? null : <span className="sv-tn-star" title={`Average of ${w.reviews} review${w.reviews === 1 ? '' : 's'} by your team`}><Stars n={w.rating} /><b>{w.rating.toFixed(1)}</b></span>}
                    {w.rating === null ? null : <span data-testid="s7-tailor-reviews">{w.reviews} review{w.reviews === 1 ? '' : 's'}</span>}
                    {w.orders > 0 ? <span data-testid="s7-tailor-orders">{w.orders} order{w.orders === 1 ? '' : 's'}</span> : null}
                    {w.rating === null && w.orders === 0 ? <span>New to your network</span> : null}
                    {w.standing === 'preferred' ? <span className="sv-sl">Preferred</span> : null}
                    {w.standing === 'do_not_use' ? <span className="sv-su">Do not use</span> : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : null}

      {pill === 'cats' ? (
        pieces !== null && pieces.length === 0 ? <div className="sv-tn-e" data-testid="s7-tailor-no-pieces">No catalogue pieces yet.</div> : (
          <div className="sv-tn-pg">
            {(pieces ?? []).map((c) => (
              <article key={c.id} className="sv-tn-pc" data-testid="s7-tailor-piece" data-piece={c.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a presigned link from the studio's own storage */}
                <div className="sv-im">{c.imageUrl === null ? <span>No photo</span> : <img src={c.imageUrl} alt={c.title} />}</div>
                <div className="sv-bd">
                  <h4>{c.title}</h4>
                  <small>{c.category === null ? c.vendorName : `${c.category} · ${c.vendorName}`}</small>
                  {c.priceMinor === null ? null : <div className="sv-mt"><b>from {rupees(c.priceMinor, c.currency)}</b></div>}
                  <div className="sv-tn-ac">
                    <Link className="sv-tn-b" href={`/tailor-requests?pill=req&new=1&vendorId=${encodeURIComponent(c.vendorId)}&like=${encodeURIComponent(c.id)}`} data-testid="s7-tailor-quote">Request quote</Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}

      {pill === 'req' ? (compose !== null ? <div data-testid="s7-tailor-compose">{compose}</div> : (
        <>
          <div className="s7-tn-new">
            <Link className="sv-tn-b sv-dk" href="/tailor-requests?pill=req&new=1" data-testid="s7-tailor-new">+ New request</Link>
            <Link className="sv-tn-b" href="/tailor-requests?tab=requests" data-testid="s7-tailor-inbox">Replies, gallery and orders board</Link>
          </div>
          {activity !== null && activity.sent.length === 0 ? (
            <div className="sv-tn-e"><b>Nothing sent yet.</b><span>Open a tailor and send measurements, patterns, moodboards or raw-material requests. Everything is logged here.</span></div>
          ) : (
            <div className="sv-tn-lg">
              {(activity?.sent ?? []).map((l) => (
                <Link key={l.id} className="sv-tn-lr" href={hrefFor('tailor-request', l.id)} data-testid="s7-tailor-sent" data-request={l.id}>
                  <span className="sv-ty">{REQUEST_KIND_LABEL[l.kind] ?? l.kind}</span>
                  <div><b>{l.subject}</b><small>to {l.vendorName} · {l.projectTitle} · {label(l.status)}</small></div>
                  <em>{agoOf(l.at, now)}</em>
                </Link>
              ))}
            </div>
          )}
        </>
      )) : null}

      {pill === 'trk' ? (
        <>
          <h4 className="sv-tn-h4">Purchase orders</h4>
          {activity !== null && activity.orders.length === 0 ? <div className="sv-tn-e">No orders placed yet.</div> : (
            <div className="sv-tn-lg">
              {(activity?.orders ?? []).map((o) => (
                <Link key={o.id} className="sv-tn-lr" href={hrefFor('purchase-order', o.id)} data-testid="s7-tailor-order" data-order={o.id}>
                  <span className="sv-ty">{o.reference}</span>
                  <div><b>{o.title}</b><small>{o.vendorName} · {o.projectTitle}{o.dueOn === null ? '' : ` · due ${o.dueOn}`} · {label(o.status)}</small></div>
                  <em>{o.lines === 0 ? 'No lines yet' : rupees(o.totalMinor, o.currency)}</em>
                </Link>
              ))}
            </div>
          )}
          <h4 className="sv-tn-h4">Shipments</h4>
          {activity !== null && activity.shipments.length === 0 ? <div className="sv-tn-e">No shipments yet.</div> : (
            <div className="sv-tn-lg">
              {(activity?.shipments ?? []).map((s) => (
                <Link key={s.id} className="sv-tn-lr" href={hrefFor('vendor', s.vendorId, { view: 'shipping' })} data-testid="s7-tailor-shipment" data-shipment={s.id}>
                  <span className={`sv-ty${s.status === 'delivered' ? ' sv-ok' : ''}`}>{label(s.status)}</span>
                  <div><b>{s.title}</b><small>{s.vendorName}{s.courier === null ? '' : ` · ${s.courier}`}{s.trackingRef === null ? '' : ` ${s.trackingRef}`} · {s.projectTitle}</small></div>
                  <em>{s.deliveredOn !== null ? `delivered ${s.deliveredOn}` : s.dueOn === null ? '' : `due ${s.dueOn}`}</em>
                </Link>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
