'use client';

/**
 * SIR'S DESIGN STUDIO LIBRARY (`VIEWS.designstudio`, `dsForm`): "Designs owned
 * by us, uploaded from the backend". His four tiles, his table (columns,
 * filters, search, bulk Publish and Move to draft), Upload design, his card
 * editor on a row, Publish / Unpublish, Delete; above them his page bar and
 * his Table | Cards toggle.
 *
 * Every figure is the database's: Downloads counts the downloads users made
 * (a free design's file, from the Studio's Design Studio library); Images
 * counts the pictures the designs carry. Users see a design once it is
 * Published.
 *
 * A "Design customization" design is a product of the Studio's Design
 * customizations and styling shop (0180): its upload form and its Shop details
 * keep what the shop card prints — a description, the sizes, what it can be
 * customised with, the fabrics it comes in and a minimum order.
 */
import { useState } from 'react';

import { send, useRead } from '../api';
import { Chip, Empty, Note, Nmt } from '../bits';
import { CardEditor } from '../CardEditor';
import { CardsView } from '../CardsView';
import { Kpi } from '../charts';
import { CmsTable } from '../CmsTable';
import { useCms } from '../CmsShell';
import { DSC, uploadCmsImage, type DesignRow } from '../content';
import { ago, colAt, cx, fmt, hue, inr, sum } from '../format';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { PageBar } from '../PageBar';
import { OPTIONS, wordList } from '../../../lib/customize';

/** What the Design customizations shop card prints (0180), as GET /api/admin/cms/designs answers it. */
type ShopFields = { description?: string | null; sizes?: string[] | null; customiseWith?: string[] | null; fabrics?: string[] | null; minPieces?: number | null };
const SHOP_CAT = 'Design customization';
const SHOP_FIELDS = [
  { k: 'description', l: 'Shop description (Design customization)', t: 'textarea' as const, ph: 'e.g. Breathable mesh jersey with a sporty fit' },
  { k: 'sizes', l: 'Sizes, separated by commas', half: true, ph: 'S, M, L, XL, XXL' },
  { k: 'fabrics', l: 'Fabrics it comes in, separated by commas', half: true, ph: 'Cotton jersey, Wool melton' },
  { k: 'minPieces', l: 'Minimum order in pieces (0 if none)', t: 'number' as const, half: true },
  ...OPTIONS.map((o) => ({ k: `with${o.key}`, l: `Customise with ${o.key}`, t: 'toggle' as const, half: true })),
];
/** The form's values as the shop details the API keeps; a list left empty is "not said". */
const shopOf = (o: Record<string, unknown>): ShopFields => {
  const min = Number(o['minPieces']);
  const withs = OPTIONS.filter((x) => o[`with${x.key}`] === true).map((x) => x.key);
  return {
    description: String(o['description'] ?? '').trim() === '' ? null : String(o['description']).trim(),
    sizes: wordList(String(o['sizes'] ?? '')), fabrics: wordList(String(o['fabrics'] ?? '')),
    minPieces: Number.isInteger(min) && min > 0 ? min : null, customiseWith: withs.length === 0 ? null : withs,
  };
};

export function DesignStudioPage(): React.ReactElement {
  const [load, reload] = useRead<{ rows: DesignRow[] }>('/api/admin/cms/designs');
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [now] = useState(() => Date.now());
  const done = (): void => { reload(); refreshCounts(); };

  if (load.state === 'loading') return <><PageBar title="Design Studio landing" /><div className={cx('card')}><Empty>Reading the library…</Empty></div></>;
  if (load.state === 'refused') return <><PageBar title="Design Studio landing" /><Note>{load.error}</Note></>;
  const rows = load.value.rows;
  const paid = rows.filter((d) => d.price > 0);

  const edit = (r: DesignRow): void => open(
    <CardEditor kind="ds" item={r} style={r.card} cardImgUrl={r.cardImgUrl} itemImgUrl={r.imgUrl} onSaved={done} />,
  );
  const setStatus = async (ids: string[], status: string, said: (n: number) => string): Promise<void> => {
    const r = await send<{ moved: number }>('/api/admin/cms/designs/status', 'POST', { ids, status });
    if (r.error !== null) { toast(r.error); return; }
    toast(said(r.value?.moved ?? 0));
    done();
  };
  const upload = (): void => open(
    <FormModal title="Upload a design" sub="Appears in the Design Studio once published" label="Upload" testId="cms-design-form"
      fields={[
        { k: 'title', l: 'Title', half: true }, { k: 'cat', l: 'Category', t: 'select', o: DSC, half: true },
        { k: 'price', l: 'Price in rupees (0 for free)', t: 'number', half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Published', 'Draft', 'In review'], half: true },
        { k: 'img', l: 'Design image (for a Design customization, a cut-out PNG or WebP takes colours on the garment only)', t: 'file' },
        ...SHOP_FIELDS,
      ]}
      vals={{ status: 'Draft', cat: DSC[0], price: 0, ...Object.fromEntries(OPTIONS.map((x) => [`with${x.key}`, true])) }}
      save={async (o) => {
        if (String(o['title'] ?? '').trim() === '') return 'Add a title';
        let image: string | null = null;
        if (o['img'] instanceof File) {
          const up = await uploadCmsImage(o['img'], 'design');
          if (up.error !== null) return up.error;
          image = up.sha;
        }
        const r = await send('/api/admin/cms/designs', 'POST', { title: o['title'], cat: o['cat'], price: Number(o['price']), status: o['status'], image,
          ...(o['cat'] === SHOP_CAT ? { shop: shopOf(o) } : {}) });
        if (r.error !== null) return r.error;
        toast('Saved');
        done();
        return null;
      }} />,
  );
  // The shop card's details of a Design customization product (0180), edited on their own.
  const shopDetails = (r: DesignRow & ShopFields): void => open(
    <FormModal title="Shop details" sub={`${r.title} · what the Design customizations shop card prints`} label="Save" testId="cms-design-shop-form"
      fields={SHOP_FIELDS}
      vals={{ description: r.description ?? '', sizes: (r.sizes ?? []).join(', '), fabrics: (r.fabrics ?? []).join(', '), minPieces: r.minPieces ?? 0,
        ...Object.fromEntries(OPTIONS.map((x) => [`with${x.key}`, (r.customiseWith ?? []).includes(x.key)])) }}
      save={async (o) => {
        const x = await send(`/api/admin/cms/designs/${r.id}`, 'PUT', { title: r.title, cat: r.cat, price: r.price, status: r.status, image: null, shop: shopOf(o) });
        if (x.error !== null) return x.error;
        toast('Saved');
        done();
        return null;
      }} />,
  );
  const remove = (r: DesignRow): void => open(
    <ConfirmBox msg={`Delete "${r.title}"? This removes it from the Studio.`} label="Delete" onYes={async () => {
      const x = await send(`/api/admin/cms/designs/${r.id}`, 'DELETE');
      if (x.error !== null) return x.error;
      toast('Deleted');
      done();
      return null;
    }} />,
  );

  const table = (
    <div className={cx('card')} data-card>
      <CmsTable<DesignRow> id="ds" name="designs" rows={rows}
        filters={[{ k: 'cat', l: 'Category' }, { k: 'status', l: 'Status' }, { k: 'author', l: 'Author' }]}
        search={['title', 'ref', 'cat']} add="Upload design" onAdd={upload}
        cols={[
          { k: 'title', l: 'Design', f: (r) => <Nmt n={r.title} s={`${r.ref} · ${r.cat}`} tint={colAt(hue(r.id))} img={r.imgUrl} /> },
          { k: 'cat', l: 'Category' },
          { k: 'price', l: 'Price', a: 'right', f: (r) => (r.price > 0 ? inr(r.price) : 'Free') },
          { k: 'imgs', l: 'Images', a: 'right' },
          { k: 'dl', l: 'Downloads', a: 'right', f: (r) => fmt(r.dl) },
          { k: 'author', l: 'Author' },
          { k: 'updatedAt', l: 'Updated', f: (r) => ago(r.updatedAt, now), v: (r) => Date.parse(r.updatedAt) },
          { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
        ]}
        onRow={edit}
        actions={[
          { l: 'Edit card', i: 'pen', fn: edit },
          { l: 'Shop details', i: 'pen', fn: (r) => shopDetails(r as DesignRow & ShopFields), if: (r) => r.cat === SHOP_CAT },
          { l: 'Publish', c: 'ok', fn: (r) => void setStatus([r.id], 'Published', () => 'Published'), if: (r) => r.status !== 'Published' },
          { l: 'Unpublish', fn: (r) => void setStatus([r.id], 'Draft', () => 'Moved to draft'), if: (r) => r.status === 'Published' },
          { l: 'Delete', c: 'no', i: 'trash', ico: true, fn: remove },
        ]}
        bulk={[
          { l: 'Publish', fn: (ids) => setStatus(ids, 'Published', () => `${ids.length} published`) },
          { l: 'Move to draft', fn: (ids) => setStatus(ids, 'Draft', () => `${ids.length} moved to draft`) },
        ]} />
    </div>
  );

  return (
    <div data-testid="cms-page-designstudio">
      <PageBar title="Design Studio landing" />
      <CardsView view="designstudio" kind="ds" rows={rows} table={
        <>
          <div className={cx('bento')} style={{ marginBottom: 14 }}>
            <div className={cx('c3')}><Kpi l="Designs" v={fmt(rows.length)} d={`${fmt(rows.filter((d) => d.status === 'Published').length)} published`} k="#8b6cf0" ico="pen" testId="kpi-designs" /></div>
            <div className={cx('c3')}><Kpi l="Downloads" v={fmt(sum(rows, (d) => d.dl))} d="all time" k="#1f9a7b" ico="dl" testId="kpi-downloads" /></div>
            <div className={cx('c3')}><Kpi l="Paid designs" v={fmt(paid.length)} d={paid.length === 0 ? 'none yet' : `avg ${inr(sum(paid, (d) => d.price) / paid.length)}`} k="#d98a1d" ico="coin" testId="kpi-paid" /></div>
            <div className={cx('c3')}><Kpi l="Images in library" v={fmt(sum(rows, (d) => d.imgs))} d="owned by us" k="#e0527a" ico="image" testId="kpi-images" /></div>
          </div>
          {table}
        </>
      } onOpen={edit} />
    </div>
  );
}
