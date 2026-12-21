'use client';

/**
 * SIR'S 7 DECEMBER WISH LIST — "heart anything in the shop, marketplace or gigs. Your wish list gathers it with a
 * running total" (0186; GET /api/wishlist).
 *
 * One list: the studio's hearted products (marketplace listings, shop products, design customizations) and this
 * person's saved gigs, newest first. Each price is the API's, read from the thing now, and says what it is for: to
 * buy, from a starting price, a day's rent, or no price at all (a gig's pay is words) — never a ₹0 for a price nobody
 * gave. The running total is the API's too, with the items it leaves out counted beside it.
 *
 * "Move it to the project": tick items (each by its key, `<kind>:<id>` — never a row position), pick the production
 * and its month, and each becomes one row of that production's budget. The API says how many it added; moving the
 * same item again adds nothing. An item that cannot be moved (no price, a day rate, sold) has no tick.
 */
/* Sir's 7 December Leads, Wish list and MOU: his My Library frame, and what his file draws for them. Loaded with these. */
import '../../app/studio-s7-deals.css';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { deal, moneyLine, plural, priceWords, type Money, type WishPrice } from '../../lib/deals';
import { StudioIcon } from '../studio/StudioIcon';

type WishKind = 'listing' | 'public_listing' | 'shop_product' | 'design_product' | 'gig';
interface WishItem {
  key: string; kind: WishKind; refId: string; from: string; title: string; seller: string | null; price: WishPrice;
  available: boolean; status: string | null; savedAt: string; savedBy: string | null; href: string;
  inBudgets: { projectId: string; title: string }[];
}
interface WishListBody {
  items: WishItem[];
  total: { totals: Money[]; count: number; priced: number; noPrice: number; perDay: number; gone: number; fromPrices: number };
  projects: { id: string; title: string; months: number | null }[];
  canWrite: boolean;
}
interface Moved { added: number; already: number; said: string; project: { id: string; title: string }; list: WishListBody }

/** Whether "Move it to the project" can take an item: something to buy, still for sale, at a price. */
const movable = (i: WishItem): boolean => i.available && i.kind !== 'gig' && (i.price.kind === 'each' || i.price.kind === 'from') && i.price.minor !== null;

export function WishList(): React.ReactElement {
  const [list, setList] = useState<WishListBody | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [projectId, setProjectId] = useState('');
  const [month, setMonth] = useState(1);
  const [moved, setMoved] = useState<{ said: string; projectId: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    const r = await deal<WishListBody>('GET', '/api/wishlist');
    if (r.ok) { setList(r.value); setFailed(null); } else setFailed(r.error);
  }, []);
  useEffect(() => { void load(); }, [load]);

  // A production chosen once stays chosen; the first one is offered until then.
  const project = list?.projects.find((p) => p.id === projectId) ?? list?.projects[0] ?? null;
  const months = Math.max(1, Math.min(36, project?.months ?? 12));
  const can = list?.canWrite === true;
  const pickable = (list?.items ?? []).filter(movable);
  const chosen = pickable.filter((i) => picked.has(i.key));

  const toggle = (key: string): void => setPicked((s) => {
    const next = new Set(s);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const unheart = async (i: WishItem): Promise<void> => {
    const path = i.kind === 'gig' ? `/api/gigs/${encodeURIComponent(i.refId)}/save` : `/api/library/saves/${i.kind}/${encodeURIComponent(i.refId)}`;
    const r = await deal<unknown>('DELETE', path);
    if (!r.ok) { setProblem(r.error); return; }
    setProblem(null);
    setPicked((s) => { const next = new Set(s); next.delete(i.key); return next; });
    await load();
  };

  const move = async (): Promise<void> => {
    if (project === null || chosen.length === 0) return;
    setBusy(true);
    const r = await deal<Moved>('POST', '/api/wishlist/move', { projectId: project.id, month: Math.min(month, months), keys: chosen.map((i) => i.key) });
    setBusy(false);
    if (!r.ok) { setProblem(r.error); setMoved(null); return; }
    setProblem(null);
    setList(r.value.list);
    setPicked(new Set());
    setMoved({ said: r.value.said, projectId: r.value.project.id });
  };

  const t = list?.total;
  return (
    <div className="sv-abp sv-sup sv-lbp sv-x2 sv-own s7d-page" data-testid="wish-page" data-hydrated={list === null ? 'false' : 'true'}>
      <div className="sv-sp-head">
        <span className="sv-sp-logo s7d-logo-wish"><StudioIcon n="heart" s={26} sw={1.6} /></span>
        <h1 className="sv-sp-title">Wish list</h1>
        <span className="s7d-sp" />
        <Link className="sv-x sv-sp-x" href="/gigs">✕ Close</Link>
      </div>
      <div className="sv-x2-pg">
        <div className="sv-x2-hd">
          <div>
            {/* The head line above is the page's one h1 and its one name; this block keeps the group and the sentence (named once, the client, 20 December). */}
            <small>Freelance gigs</small>
            <p>Heart anything in the shop, marketplace or gigs. Your wish list gathers it with a running total.</p>
          </div>
        </div>

        {failed !== null ? <div className="sv-x2-empty" role="alert" data-testid="wish-failed"><b>The wish list could not be read</b><p>{failed}</p></div> : null}
        {list === null && failed === null ? <p className="sv-x2-mut" aria-busy="true">Reading your wish list…</p> : null}

        {list !== null && t !== undefined ? (
          <div className="s7d-wish">
            <div>
              {list.items.length === 0 ? (
                <div className="s7d-note" data-testid="wish-empty">
                  Nothing hearted yet. Heart a piece in the <Link href="/shop">Shop</Link>, the <Link href="/marketplace">Marketplace</Link> or
                  {' '}<Link href="/designer/styling">Design customizations</Link>, or save a gig on <Link href="/gigs">Find work</Link>, and it is gathered here.
                </div>
              ) : (
                <div className="s7d-items" data-testid="wish-items">
                  {list.items.map((i) => {
                    const canMove = can && movable(i);
                    return (
                      <article key={i.key} className="s7d-item" data-testid="wish-item" data-key={i.key} data-available={i.available ? 'true' : 'false'}>
                        {canMove ? (
                          <input type="checkbox" checked={picked.has(i.key)} onChange={() => toggle(i.key)} aria-label={`Pick ${i.title} to move`} data-testid="wish-pick" />
                        ) : <span aria-hidden="true" className="s7d-nopick"><StudioIcon n="heart" s={16} sw={2} /></span>}
                        <div>
                          <b><Link href={i.href}>{i.title}</Link></b>
                          <div className="s7d-tags">
                            <span className="s7d-tag">{i.from}</span>
                            {i.seller !== null ? <span className="s7d-tag">{i.seller}</span> : null}
                            {i.status !== null ? <span className="s7d-tag" data-testid="wish-status">{i.status}</span> : null}
                            {i.inBudgets.map((b) => (
                              <span key={b.projectId} className="s7d-tag s7d-in" data-testid="wish-in-budget" data-project={b.projectId}>In {b.title} budget</span>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className={i.price.kind === 'none' ? 's7d-price s7d-none' : 's7d-price'} data-testid="wish-price">{priceWords(i.price)}</div>
                          {can ? (
                            <button type="button" className="sv-x2-b sv-g sv-sm s7d-unheart" onClick={() => { void unheart(i); }} aria-label={`Take ${i.title} off the wish list`}
                              data-testid="wish-unheart">Remove</button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {problem !== null ? <p className="s7d-problem" role="alert" data-testid="wish-problem">{problem}</p> : null}
            </div>

            <aside className="s7d-total" data-testid="wish-total" aria-label="Running total">
              <small>Running total</small>
              <b data-testid="wish-total-sum">{moneyLine(t.totals) ?? (t.count === 0 ? 'Nothing yet' : 'No prices yet')}</b>
              <ul>
                <li data-testid="wish-count">{plural(t.count, 'item', 'items')}, {t.priced} added up</li>
                {t.fromPrices > 0 ? <li data-testid="wish-from">{plural(t.fromPrices, 'is a starting price', 'are starting prices')}, so the total is a starting figure</li> : null}
                {t.noPrice > 0 ? <li data-testid="wish-noprice">{plural(t.noPrice, 'has', 'have')} no price, not added</li> : null}
                {t.perDay > 0 ? <li data-testid="wish-perday">{plural(t.perDay, 'is a rental', 'are rentals')} priced by the day, not added</li> : null}
                {t.gone > 0 ? <li data-testid="wish-gone">{plural(t.gone, 'is', 'are')} no longer for sale, not added</li> : null}
              </ul>

              {can ? (
                list.projects.length === 0 ? (
                  <p className="sv-x2-mut">Start a production to move items into its budget.</p>
                ) : (
                  <>
                    <label htmlFor="wish-project">Move to the production</label>
                    <select id="wish-project" value={project?.id ?? ''} onChange={(e) => { setProjectId(e.currentTarget.value); setMoved(null); }} data-testid="wish-project">
                      {list.projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                    <label htmlFor="wish-month">In its month</label>
                    <select id="wish-month" value={Math.min(month, months)} onChange={(e) => setMonth(Number(e.currentTarget.value))} data-testid="wish-month">
                      {Array.from({ length: months }, (_, n) => n + 1).map((m) => <option key={m} value={m}>Month {m}</option>)}
                    </select>
                    {pickable.length > 0 ? (
                      <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => setPicked(chosen.length === pickable.length ? new Set() : new Set(pickable.map((i) => i.key)))}
                        data-testid="wish-pick-all">{chosen.length === pickable.length ? 'Clear the picks' : 'Pick everything with a price'}</button>
                    ) : null}
                    <button type="button" className="sv-x2-b s7d-wishb" disabled={busy || chosen.length === 0} onClick={() => { void move(); }} data-testid="wish-move">
                      {chosen.length === 0 ? 'Pick items to move' : `Move ${plural(chosen.length, 'item', 'items')} to the budget`}
                    </button>
                    {moved !== null ? (
                      <p className="s7d-ok" role="status" data-testid="wish-said">
                        {moved.said} <Link href={`/budget?project=${encodeURIComponent(moved.projectId)}`} data-testid="wish-open-budget">Open the budget →</Link>
                      </p>
                    ) : null}
                  </>
                )
              ) : <p className="sv-x2-mut">A viewer reads the wish list; the team moves items into a budget.</p>}
            </aside>
          </div>
        ) : null}
      </div>
    </div>
  );
}
