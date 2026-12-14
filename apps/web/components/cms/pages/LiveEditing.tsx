'use client';

/**
 * SIR'S LIVE EDITING (Costume CMS, 14 December: VIEWS.live, lvMap), at
 * /admin/live?page=<id>: his sitemap on the left, the page as visitors see it
 * on the right, at Desktop, Tablet (820 px) or Mobile (390 px), and every word
 * on it a place to type (components/site/LiveBlocks.tsx).
 *
 * His bar: the page's title and address, the screen sizes, Unsaved changes or
 * the page's status, Undo, Discard, Save draft, Publish, and Form editor. His
 * sitemap groups the pages by the menu that opens them: Top menu, Side menu,
 * Utility links, then the pages no menu opens, then Content pages.
 *
 * Where it departs from his file: only words are changed here. His in-place
 * picture replacing, his hover controls to move, copy or delete a block, his
 * formatting bar, and his "+ Page" and "build" for a menu item with no page
 * are the Page designer's, the Form editor's and Menus and pages' jobs, each
 * of which already does them; his sitemap's list of a page's sections is not
 * drawn.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type CSSProperties } from 'react';

import { asBlocks, asTheme, themeStyle, type Block } from '../../../lib/site-blocks';
import { CmsBlocks, type SiteRecords } from '../../site/CmsBlocks';
import { changesLine, holdStill, useLive } from '../../site/LiveBlocks';
import { send, useRead } from '../api';
import { Btn, Chip, Empty, Note } from '../bits';
import { cx } from '../format';
import { ConfirmBox, useLayer } from '../layer';

interface MapPage { id: string; title: string; slug: string; status: string; kind: string; menu: 'top' | 'side' | 'utility' | null; label: string | null; shown: boolean | null }
interface PageFull { id: string; title: string; slug: string; status: string; theme: unknown; blocks: unknown }
type Dev = 'd' | 't' | 'm';

const GROUPS: [string, (p: MapPage) => boolean][] = [
  ['Top menu', (p) => p.menu === 'top'],
  ['Side menu', (p) => p.menu === 'side'],
  ['Utility links', (p) => p.menu === 'utility'],
  ['Other pages', (p) => p.menu === null && p.kind === 'page'],
  ['Content pages', (p) => p.menu === null && p.kind !== 'page'],
];

export function LiveEditing({ initialPage, records }: { initialPage: string | null; records: SiteRecords }): React.ReactElement {
  const router = useRouter();
  const { open } = useLayer();
  const [map, reloadMap] = useRead<{ pages: MapPage[] }>('/api/admin/cms/live/pages');
  const [id, setId] = useState<string | null>(initialPage);
  const [q, setQ] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (id !== null || map.state !== 'ok') return;
    setId(map.value.pages.find((p) => p.title === 'About us')?.id ?? map.value.pages[0]?.id ?? null);
  }, [id, map]);

  if (map.state === 'loading') return <Empty>Reading the sitemap…</Empty>;
  if (map.state === 'refused') return <div className={cx('card')}><Note>{map.error}</Note></div>;
  const pages = map.value.pages;

  const go = (next: string): void => {
    const move = (): void => { setDirty(false); setId(next); router.replace(`/admin/live?page=${encodeURIComponent(next)}`, { scroll: false }); };
    if (!dirty) { move(); return; }
    open(<ConfirmBox msg="Your changes on this page are not saved. Open the other page without them?" label="Open without saving" onYes={async () => { move(); return null; }} />);
  };
  const ql = q.trim().toLowerCase();
  const shown = pages.filter((p) => ql === '' || p.title.toLowerCase().includes(ql) || p.slug.toLowerCase().includes(ql));
  const live = pages.filter((p) => p.status === 'Published').length;

  return (
    <div className={cx('lv-wrap')} data-testid="lv">
      <aside className={cx('lv-map')} aria-label="Sitemap">
        <div className={cx('row')} style={{ marginBottom: 6 }}>
          <b style={{ font: '700 13px var(--cms-fh)', letterSpacing: '.06em', textTransform: 'uppercase' }}>Sitemap</b>
        </div>
        <input type="text" className={cx('in')} placeholder="Find a page" aria-label="Find a page" value={q} onChange={(e) => setQ(e.target.value)} data-testid="lv-q" />
        <div className={cx('sub')} style={{ margin: '6px 4px 4px' }} data-testid="lv-count">{`${pages.length} pages, ${live} published`}</div>
        {GROUPS.map(([g, inGroup]) => {
          const list = shown.filter(inGroup);
          if (list.length === 0) return null;
          return (
            <div key={g}>
              <h4 className={cx('sm-h')}>{g}</h4>
              {list.map((p) => (
                <button key={p.id} type="button" className={cx(p.id === id ? 'sm-n on' : 'sm-n')} aria-current={p.id === id ? 'page' : undefined}
                  onClick={() => go(p.id)} data-testid="lv-page" data-page={p.id}>
                  <i className={cx(p.status === 'Published' ? 'sm-d ok' : 'sm-d dr')} aria-hidden="true" />
                  <span>{p.label ?? p.title}{p.shown === false ? ' (hidden)' : ''}</span>
                </button>
              ))}
            </div>
          );
        })}
        {shown.length === 0 ? <p className={cx('sub')} style={{ padding: 8 }}>No page matches.</p> : null}
      </aside>
      <div style={{ minWidth: 0 }}>
        {id === null ? <Empty>There are no CMS pages yet. Add one in Menus and pages or Content pages.</Empty>
          : <LivePane key={id} id={id} records={records} onDirty={setDirty} onSaved={reloadMap} />}
      </div>
    </div>
  );
}

function LivePane({ id, records, onDirty, onSaved }: { id: string; records: SiteRecords; onDirty: (d: boolean) => void; onSaved: () => void }): React.ReactElement {
  const [load, reload] = useRead<PageFull>(`/api/admin/cms/live/pages/${encodeURIComponent(id)}`);
  if (load.state === 'loading') return <Empty>Opening the page…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  return <LiveSite page={load.value} start={asBlocks(load.value.blocks)} records={records} onDirty={onDirty} onSaved={() => { onSaved(); reload(); }} />;
}

function LiveSite({ page, start, records, onDirty, onSaved }: {
  page: PageFull; start: Block[]; records: SiteRecords; onDirty: (d: boolean) => void; onSaved: () => void;
}): React.ReactElement {
  const { toast } = useLayer();
  const live = useLive(start);
  const [dev, setDev] = useState<Dev>('d');
  const [status, setStatus] = useState(page.status);
  const [busy, setBusy] = useState(false);
  const changed = live.changes > 0;
  useEffect(() => { onDirty(changed); }, [changed, onDirty]);

  const save = async (to: 'Published' | 'Draft'): Promise<void> => {
    setBusy(true);
    const r = await send(`/api/admin/cms/live/pages/${encodeURIComponent(page.id)}`, 'PUT', { blocks: live.blocks, status: to });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    live.saved();
    setStatus(to);
    toast(to === 'Published' ? 'Published. Live on the site' : 'Saved as draft');
    onSaved();
  };
  return (
    <>
      <div className={cx('lv-top')}>
        <div className={cx('lv-row')}>
          <b style={{ font: '700 16px var(--cms-fh)', letterSpacing: '.05em', textTransform: 'uppercase' }} data-testid="lv-title">{page.title}</b>
          <small className={cx('sub')}>{page.slug}</small>
          <div className={cx('seg')} role="group" aria-label="Screen size">
            {([['d', 'Desktop'], ['t', 'Tablet'], ['m', 'Mobile']] as const).map(([k, name]) => (
              <button key={k} type="button" className={dev === k ? cx('on') : undefined} aria-pressed={dev === k} onClick={() => setDev(k)} data-testid={`lv-dev-${k}`}>{name}</button>
            ))}
          </div>
          <span className={cx('sp')} />
          <span data-testid="lv-state">{changed ? <Chip t={changesLine(live.changes)} tone="a" /> : <Chip t={status} />}</span>
          <Btn c="g sm" onClick={live.undo} disabled={!live.canUndo} testId="lv-undo">Undo</Btn>
          <Btn c="g sm" onClick={live.discard} disabled={!changed} testId="lv-discard">Discard</Btn>
          <Btn c="g sm" onClick={() => void save('Draft')} disabled={busy} testId="lv-draft">Save draft</Btn>
          <Btn c="vi sm" onClick={() => void save('Published')} disabled={busy} testId="lv-publish">Publish</Btn>
          <Link className={cx('btn g sm')} href={`/admin/pages/${page.id}`} data-testid="lv-form">Form editor</Link>
        </div>
      </div>
      <p className={cx('lv-hint')}>Click any text and type. Pictures, and adding, moving or removing sections, are changed in the Page designer; formatted text in the Form editor.</p>
      <div className={cx('lv-stage')}>
        <div className={cx(`lv-site lv-${dev}`)} data-testid="lv-site" data-dev={dev} onClickCapture={holdStill}>
          <div className={cx('pepv')} data-look="" style={themeStyle(asTheme(page.theme)) as CSSProperties}>
            {live.keyed.length === 0 ? <Empty>This page has no sections yet. Add them in the Page designer.</Empty>
              : <CmsBlocks blocks={live.keyed} site records={records} edit={live.edit} />}
          </div>
        </div>
      </div>
    </>
  );
}
