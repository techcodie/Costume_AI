'use client';

/**
 * SIR'S MARKETPLACE (`VIEWS.market`): every listing published to every studio
 * (public_listings, 0168), rent or sell, its city, its views, its open
 * reports, and his two row actions. Approve lets a listing waiting for review
 * go public; Remove refuses a waiting one or takes a live one down, and
 * settles its open reports.
 *
 * Where this departs from his file, and why:
 *   - The switch "New listings wait for review" is ours: his queue reviews
 *     listings, and the platform decides whether they wait. Off by default.
 *   - Edit and a row's click open ONE drawer (ListingEditor): the
 *     Marketplace's own card at its top as a live preview, the listing's
 *     pictures, and the words a seller would want corrected. Save writes the
 *     seller's listing and its published copy together (0203). His "Edit
 *     card" is gone; it edited a likeness of the card, not the listing.
 *   - No Add listing: a listing is a seller's, with their own photos from
 *     their studio's library, so it is made on the site by that seller.
 */
import { send, useRead } from '../api';
import { Chip, Nmt, Sw } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { ago, cx, fmt } from '../format';
import { useLayer } from '../layer';
import { ListingEditor } from '../ListingEditor';
import { PageBar, Reading, rs } from './commerce-common';

interface Listing {
  id: string; ref: string; item: string; seller: string; type: 'Rent' | 'Sell'; priceMinor: number; currency: string; unit: string;
  city: string; views: number; reports: number; listed: string; status: string;
}
interface MarketData { listings: Listing[]; review: boolean }

export function MarketPage(): React.ReactElement {
  const [load, reload] = useRead<MarketData>('/api/admin/cms/market');
  return (
    <>
      <PageBar t="Marketplace" />
      <Reading load={load}>{(d) => <Market d={d} reload={reload} />}</Reading>
    </>
  );
}

function Market({ d, reload }: { d: MarketData; reload: () => void }): React.ReactElement {
  const layer = useLayer();
  const { refreshCounts } = useCms();
  const now = Date.now();
  const act = async (l: Listing, verb: 'approve' | 'remove', msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/market/${encodeURIComponent(l.id)}/${verb}`, 'POST');
    if (r.error !== null) { layer.toast(r.error); return; }
    layer.toast(msg);
    reload();
    refreshCounts();
  };
  /* Edit and a row's click: one drawer, the Marketplace's card as its live preview (ListingEditor). */
  const edit = (l: Listing): void => {
    layer.open(<ListingEditor id={l.id} onDone={(msg) => { layer.toast(msg); reload(); }} />);
  };
  const setReview = async (on: boolean): Promise<void> => {
    const r = await send('/api/admin/cms/market/review', 'PUT', { on });
    layer.toast(r.error ?? (on ? 'New listings now wait for review' : 'New listings go public at once'));
    reload();
  };
  const cols: Col<Listing>[] = [
    { k: 'item', l: 'Listing', f: (r) => <Nmt n={r.item} s={`${r.ref} · ${r.seller}`} /> },
    { k: 'type', l: 'Type', f: (r) => <Chip t={r.type} /> },
    { k: 'price', l: 'Price', a: 'right', f: (r) => `${r.currency === 'INR' ? rs(r.priceMinor) : `${r.currency} ${fmt(r.priceMinor / 100)}`} ${r.unit}`.trim(), v: (r) => r.priceMinor },
    { k: 'city', l: 'City', f: (r) => r.city === '' ? '-' : r.city },
    { k: 'views', l: 'Views', a: 'right', f: (r) => fmt(r.views) },
    { k: 'reports', l: 'Reports', a: 'right', f: (r) => (r.reports > 0 ? <span className={cx('chip ch-r')}>{r.reports}</span> : '0') },
    { k: 'listed', l: 'Listed', f: (r) => ago(r.listed, now), v: (r) => r.listed },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const live = d.listings.filter((l) => l.status === 'Live').length;
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Listings" v={fmt(d.listings.length)} d={`${fmt(live)} live`} k="#3b7bdc" ico="box" testId="kpi-listings" /></div>
        <div className={cx('c3')}><Kpi l="For rent" v={fmt(d.listings.filter((l) => l.type === 'Rent').length)} d="costumes" k="#8b6cf0" ico="refresh" testId="kpi-rent" /></div>
        <div className={cx('c3')}><Kpi l="For sale" v={fmt(d.listings.filter((l) => l.type === 'Sell').length)} d="costumes" k="#1f9a7b" ico="coin" testId="kpi-sale" /></div>
        <div className={cx('c3')}><Kpi l="Reported" v={fmt(d.listings.filter((l) => l.reports > 0).length)} d="need a look" k="#c33" ico="flag" testId="kpi-reported" /></div>
      </div>
      <div className={cx('card')} data-card>
        <div className={cx('row')} style={{ gap: 10, marginBottom: 12 }} data-testid="market-review">
          <Sw on={d.review} onChange={(v) => { void setReview(v); }} label="New listings wait for review" />
          <b>New listings wait for review</b>
          <span className={cx('sub')}>{d.review ? 'On: a newly published listing waits in the Approval queue until it is approved.' : 'Off: a published listing is public at once.'}</span>
        </div>
        <CmsTable<Listing> id="mk" name="marketplace" rows={d.listings} cols={cols}
          filters={[{ k: 'status', l: 'Status' }, { k: 'type', l: 'Rent or sell' }, { k: 'city', l: 'City' }]}
          search={['item', 'seller', 'ref']} onRow={edit}
          actions={[
            { l: 'Edit', i: 'pen', fn: edit },
            { l: 'Approve', c: 'ok', if: (r) => r.status === 'Pending', fn: (r) => { void act(r, 'approve', 'Live'); } },
            { l: 'Remove', c: 'no', if: (r) => r.status === 'Live' || r.status === 'Pending', fn: (r) => { void act(r, 'remove', 'Removed'); } },
          ]} />
      </div>
    </>
  );
}
