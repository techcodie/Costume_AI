'use client';

/**
 * SIR'S MOVIE MERCHANDISE (`VIEWS.merch`, `mForm`): "Merchandise catalogue and
 * canvas templates". His four tiles, his table, Add merchandise, his card
 * editor, Publish (Live) / Unpublish, Delete; his page bar and his Table |
 * Cards toggle above.
 *
 * His rule holds in three places: this form, his card editor, and the
 * database — "Merchandise prices start at ₹2,000".
 *
 * Units sold and Revenue: `sold` is raised by orders, and no order desk exists
 * yet (the Orders group builds it), so both read 0 until one does. Revenue is
 * his own sum, units sold × the price today.
 */
import { useState } from 'react';

import { send, useRead } from '../api';
import { Chip, Empty, Note, Nmt } from '../bits';
import { CardEditor } from '../CardEditor';
import { CardsView } from '../CardsView';
import { Kpi } from '../charts';
import { CmsTable } from '../CmsTable';
import { useCms } from '../CmsShell';
import { MT, TEMPLATES, uploadCmsImage, type MerchRow } from '../content';
import { ago, colAt, cx, fmt, hue, inr, sum } from '../format';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { PageBar } from '../PageBar';

export function MerchPage(): React.ReactElement {
  const [load, reload] = useRead<{ rows: MerchRow[] }>('/api/admin/cms/merch');
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const [now] = useState(() => Date.now());
  const done = (): void => { reload(); refreshCounts(); };

  if (load.state === 'loading') return <><PageBar title="Movie Merchandise landing" /><div className={cx('card')}><Empty>Reading the catalogue…</Empty></div></>;
  if (load.state === 'refused') return <><PageBar title="Movie Merchandise landing" /><Note>{load.error}</Note></>;
  const rows = load.value.rows;

  const edit = (r: MerchRow): void => open(
    <CardEditor kind="merch" item={r} style={r.card} cardImgUrl={r.cardImgUrl} itemImgUrl={r.imgUrl} onSaved={done} />,
  );
  const setStatus = async (id: string, status: string, said: string): Promise<void> => {
    const r = await send('/api/admin/cms/merch/status', 'POST', { ids: [id], status });
    if (r.error !== null) { toast(r.error); return; }
    toast(said);
    done();
  };
  const add = (): void => open(
    <FormModal title="Add merchandise" sub="Shown in Movie Merchandise" testId="cms-merch-form"
      fields={[
        { k: 'name', l: 'Name', half: true }, { k: 'type', l: 'Product type', t: 'select', o: MT, half: true },
        { k: 'price', l: 'Price in rupees (₹2,000 or more)', t: 'number', half: true }, { k: 'moq', l: 'Minimum order', t: 'number', half: true },
        { k: 'stock', l: 'Stock', t: 'number', half: true }, { k: 'tpl', l: 'Canvas template', t: 'select', o: TEMPLATES, half: true },
        { k: 'status', l: 'Status', t: 'select', o: ['Live', 'Draft', 'Hidden'], half: true }, { k: 'img', l: 'Mockup image', t: 'file' },
      ]}
      // His starting values, except stock: a product starts with none until someone says how many there are.
      vals={{ type: MT[0], price: 2100, moq: 25, stock: 0, tpl: TEMPLATES[0], status: 'Draft' }}
      save={async (o) => {
        if (String(o['name'] ?? '').trim() === '') return 'Add a name';
        if (Number(o['price']) < 2000) return 'Merchandise prices start at ₹2,000';
        let image: string | null = null;
        if (o['img'] instanceof File) {
          const up = await uploadCmsImage(o['img'], 'merch');
          if (up.error !== null) return up.error;
          image = up.sha;
        }
        const r = await send('/api/admin/cms/merch', 'POST', {
          name: o['name'], type: o['type'], price: Number(o['price']), moq: Number(o['moq']), stock: Number(o['stock']), tpl: o['tpl'], status: o['status'], image,
        });
        if (r.error !== null) return r.error;
        toast('Saved');
        done();
        return null;
      }} />,
  );
  const remove = (r: MerchRow): void => open(
    <ConfirmBox msg={`Delete "${r.name}"? This removes it from the Studio.`} label="Delete" onYes={async () => {
      const x = await send(`/api/admin/cms/merch/${r.id}`, 'DELETE');
      if (x.error !== null) return x.error;
      toast('Deleted');
      done();
      return null;
    }} />,
  );

  const table = (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Products" v={fmt(rows.length)} d={`${fmt(rows.filter((m) => m.status === 'Live').length)} live`} k="#e0527a" ico="shop" testId="kpi-products" /></div>
        <div className={cx('c3')}><Kpi l="Units sold" v={fmt(sum(rows, (m) => m.sold))} d="all time" k="#1f9a7b" ico="box" testId="kpi-sold" /></div>
        <div className={cx('c3')}><Kpi l="Revenue" v={inr(sum(rows, (m) => m.sold * m.price))} d="merchandise only" k="#d98a1d" ico="coin" testId="kpi-revenue" /></div>
        <div className={cx('c3')}><Kpi l="In stock" v={fmt(sum(rows, (m) => m.stock))} d="units" k="#3b7bdc" ico="layers" testId="kpi-stock" /></div>
      </div>
      <div className={cx('card')} data-card>
        <CmsTable<MerchRow> id="mm" name="merchandise" rows={rows}
          filters={[{ k: 'type', l: 'Type' }, { k: 'status', l: 'Status' }, { k: 'tpl', l: 'Template' }]}
          search={['name', 'ref', 'type']} add="Add merchandise" onAdd={add}
          cols={[
            { k: 'name', l: 'Product', f: (r) => <Nmt n={r.name} s={`${r.ref} · ${r.tpl}`} tint={colAt(hue(r.id))} img={r.imgUrl} /> },
            { k: 'type', l: 'Type' },
            { k: 'price', l: 'Price', a: 'right', f: (r) => inr(r.price) },
            { k: 'moq', l: 'MOQ', a: 'right' },
            { k: 'stock', l: 'Stock', a: 'right', f: (r) => fmt(r.stock) },
            { k: 'sold', l: 'Sold', a: 'right', f: (r) => fmt(r.sold) },
            { k: 'updatedAt', l: 'Updated', f: (r) => ago(r.updatedAt, now), v: (r) => Date.parse(r.updatedAt) },
            { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
          ]}
          onRow={edit}
          actions={[
            { l: 'Edit card', i: 'pen', fn: edit },
            { l: 'Publish', c: 'ok', fn: (r) => void setStatus(r.id, 'Live', 'Published'), if: (r) => r.status !== 'Live' },
            { l: 'Unpublish', fn: (r) => void setStatus(r.id, 'Draft', 'Moved to draft'), if: (r) => r.status === 'Live' },
            { l: 'Delete', c: 'no', i: 'trash', ico: true, fn: remove },
          ]} />
      </div>
    </>
  );

  return (
    <div data-testid="cms-page-merch">
      <PageBar title="Movie Merchandise landing" />
      <CardsView view="merch" kind="merch" rows={rows} table={table} onOpen={edit} />
    </div>
  );
}
