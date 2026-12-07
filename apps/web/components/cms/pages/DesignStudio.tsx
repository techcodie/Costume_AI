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
        { k: 'img', l: 'Design image', t: 'file' },
      ]}
      vals={{ status: 'Draft', cat: DSC[0], price: 0 }}
      save={async (o) => {
        if (String(o['title'] ?? '').trim() === '') return 'Add a title';
        let image: string | null = null;
        if (o['img'] instanceof File) {
          const up = await uploadCmsImage(o['img'], 'design');
          if (up.error !== null) return up.error;
          image = up.sha;
        }
        const r = await send('/api/admin/cms/designs', 'POST', { title: o['title'], cat: o['cat'], price: Number(o['price']), status: o['status'], image });
        if (r.error !== null) return r.error;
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
