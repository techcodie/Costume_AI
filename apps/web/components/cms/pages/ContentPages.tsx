'use client';

/**
 * SIR'S CONTENT PAGES (Costume CMS, 14 December: VIEWS.cpages and
 * pdNew('content')), in Our content: lookbooks, articles and guides, each a
 * page built with the Page designer and on the site at /p/<address> while it
 * is published.
 *
 * His four figures are counted from the pages themselves: how many, how many
 * published, how many drafts, and the views the site has counted. His table,
 * with the page's kind added; his actions: Design, Preview, Publish or
 * Unpublish, Duplicate, and Delete after "Are you sure?". "Add content page"
 * is his wizard: a title, an address, a starting layout, then the designer.
 *
 * Where it departs from his file: his four sample pages, with their made-up
 * view counts, are not added; the list starts empty. His Landing layout has no
 * Numbers strip (the site keeps no such figures), and his wizard's kind is
 * asked for, because a page here is an article, a lookbook or a guide.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { CONTENT_LAYOUTS, PAGE_KINDS, asKind, layoutBlocks, type ContentLayout, type PageKind } from '../../../lib/site-blocks';
import type { SiteRecords } from '../../site/CmsBlocks';
import { send, useRead } from '../api';
import { Btn, Chip, Empty, Nm, Note } from '../bits';
import { Kpi } from '../charts';
import { CmsTable } from '../CmsTable';
import { cx, dS, fmt, sum } from '../format';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { PagePreview } from './PageDesigner';

interface ContentRow { id: string; title: string; slug: string; status: string; views: number; upd: string; kind: string; author: string }

const API = '/api/admin/cms/content-pages';
const KINDS = (['article', 'lookbook', 'guide'] as const).map((k) => [k, PAGE_KINDS[k]] as const);

export function ContentPages({ records }: { records: SiteRecords }): React.ReactElement {
  const router = useRouter();
  const { open, toast } = useLayer();
  const [load, reload] = useRead<{ pages: ContentRow[] }>(API);
  const design = (id: string): void => router.push(`/admin/pdesign?page=${encodeURIComponent(id)}`);

  if (load.state === 'loading') return <Empty>Reading content pages…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const rows = load.value.pages.map((p) => ({ ...p, kindName: PAGE_KINDS[asKind(p.kind)] }));

  const status = async (r: ContentRow, to: 'Published' | 'Draft'): Promise<void> => {
    const x = await send(`${API}/${r.id}`, 'PATCH', { status: to });
    if (x.error !== null) { toast(x.error); return; }
    toast(to === 'Published' ? 'Published' : 'Moved to draft');
    reload();
  };
  const duplicate = async (r: ContentRow): Promise<void> => {
    const x = await send(`${API}/${r.id}/duplicate`, 'POST');
    if (x.error !== null) { toast(x.error); return; }
    toast('Duplicated');
    reload();
  };
  const remove = (r: ContentRow): void => open(
    <ConfirmBox msg={`Delete "${r.title}"?`} label="Delete" onYes={async () => {
      const x = await send(`${API}/${r.id}`, 'DELETE');
      if (x.error !== null) return x.error;
      toast('Deleted');
      reload();
      return null;
    }} />,
  );

  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Content pages" v={fmt(rows.length)} d="in Our content" k="#8b6cf0" ico="pen" testId="kpi-cpages" /></div>
        <div className={cx('c3')}><Kpi l="Published" v={fmt(rows.filter((r) => r.status === 'Published').length)} d="live on the site" k="#1f9a7b" ico="check" testId="kpi-cpages-live" /></div>
        <div className={cx('c3')}><Kpi l="Drafts" v={fmt(rows.filter((r) => r.status === 'Draft').length)} d="not yet public" k="#d98a1b" ico="edit" testId="kpi-cpages-drafts" /></div>
        <div className={cx('c3')}><Kpi l="Views" v={fmt(sum(rows, (r) => r.views))} d="all content pages" k="#d2603a" ico="eye" testId="kpi-cpages-views" /></div>
      </div>
      <div className={cx('card')} data-card data-testid="cpages">
        <CmsTable id="cpg" name="content pages" rows={rows} search={['title', 'slug']}
          filters={[{ k: 'status', l: 'Status' }, { k: 'kindName', l: 'Kind' }]}
          add="Add content page" onAdd={() => open(<NewContentPage onMade={(id) => { reload(); design(id); }} />)} onRow={(r) => design(r.id)}
          cols={[
            { k: 'title', l: 'Page', f: (r) => <Nm n={r.title} s={r.slug} /> },
            { k: 'kindName', l: 'Kind' },
            { k: 'views', l: 'Views', a: 'right', f: (r) => fmt(r.views) },
            { k: 'upd', l: 'Updated', f: (r) => dS(r.upd), v: (r) => Date.parse(r.upd) },
            { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
          ]}
          actions={[
            { l: 'Design', i: 'pen', fn: (r) => design(r.id) },
            { l: 'Preview', i: 'eye', fn: (r) => open(<PagePreview pageId={r.id} records={records} />) },
            { l: 'Publish', c: 'ok', if: (r) => r.status === 'Draft', fn: (r) => void status(r, 'Published') },
            { l: 'Unpublish', if: (r) => r.status === 'Published', fn: (r) => void status(r, 'Draft') },
            { l: 'Duplicate', fn: (r) => void duplicate(r) },
            { l: 'Delete', c: 'no', fn: (r) => remove(r) },
          ]} />
      </div>
    </>
  );
}

/** His wizard: "Add a content page — Name it, choose a starting layout, then design it". */
function NewContentPage({ onMade }: { onMade: (id: string) => void }): React.ReactElement {
  const { close, toast } = useLayer();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [layout, setLayout] = useState<ContentLayout>('Article');
  const [kind, setKind] = useState<Exclude<PageKind, 'page'>>('article');
  const [busy, setBusy] = useState(false);
  const go = async (): Promise<void> => {
    const t = title.trim();
    if (t === '') { toast('Add a page title'); return; }
    setBusy(true);
    const r = await send<{ id: string }>(API, 'POST', { title: t, slug: slug.trim(), kind, blocks: layoutBlocks(layout, t) });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    const id = r.value?.id;
    if (typeof id !== 'string') { toast('The page was not created. Try again.'); return; }
    close();
    toast('Page created');
    onMade(id);
  };
  return (
    <Modal title="Add a content page" sub="Name it, choose a starting layout, then design it" testId="cpg-new"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" onClick={() => void go()} disabled={busy} testId="cpg-create">Create and design</Btn></>}>
      <div className={cx('g2')}>
        <div><label className={cx('fl')} htmlFor="cpg-t">Page title</label>
          <input id="cpg-t" type="text" value={title} placeholder="Festive lookbook 2026" onChange={(e) => setTitle(e.target.value)} data-testid="cpg-title" /></div>
        <div><label className={cx('fl')} htmlFor="cpg-s">Address</label>
          <input id="cpg-s" type="text" value={slug} placeholder="blank builds it from the title" onChange={(e) => setSlug(e.target.value)} data-testid="cpg-slug" /></div>
      </div>
      <div className={cx('pdg')} style={{ margin: '14px 0 8px' }}>Starting layout</div>
      <div className={cx('pdtp')} role="radiogroup" aria-label="Starting layout">
        {CONTENT_LAYOUTS.map(([k, what, of]) => (
          <button key={k} type="button" role="radio" aria-checked={layout === k} className={cx(layout === k ? 'pdtc on' : 'pdtc')} data-testid={`cpg-layout-${k}`}
            onClick={() => { setLayout(k); setKind(of); }}>
            <b>{k}</b><small>{what}</small>
          </button>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <label className={cx('fl')} htmlFor="cpg-k">Kind</label>
        <select id="cpg-k" value={kind} data-testid="cpg-kind" onChange={(e) => { const k = KINDS.find(([v]) => v === e.target.value); if (k !== undefined) setKind(k[0]); }}>
          {KINDS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
        </select>
      </div>
    </Modal>
  );
}
