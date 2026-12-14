'use client';

/**
 * SIR'S MENUS AND PAGES (design/uploads/costume-cms-7dec.html: VIEWS.menus,
 * topMenuHTML, sideMenuHTML, rowB, pgForm and their handlers). His tabs: Top
 * menu, Side menu, Pages, Banners, Announcements — and one of ours, Training
 * videos, so the console's working screen for them stays reachable here.
 *
 * Every row is the database's (0169), addressed by its id. The menus are the
 * app's code (lib/studio.ts); opening this page stores any code item not yet
 * stored (POST …/menus/sync), and from then each row says what the admin
 * changed over the code — what the Studio's frame draws (lib/site-menus.ts).
 *
 * Where this departs from his file, and why:
 *   - Each item the admin ADDS says where it goes: its page once published,
 *     or that it waits for that. His file has no destination for an added
 *     item; here it opens the CMS page "Edit page" makes for it.
 *   - His New page line, "Appears in the Studio footer and help centre", is
 *     not true of this app; the line says where a page is shown.
 *   - Banners have his ↑ ↓: the order is the order the Consult us page
 *     turns through them.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { AdminTraining } from '../../AdminTraining';
import { send, useRead } from '../api';
import { Btn, Chip, Empty, Nm, Note, Sw, Tabs } from '../bits';
import { CmsTable } from '../CmsTable';
import { ago, colAt, cx, dS, fmt } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { MENU_NOTES, codeCatalogue, codeLabel } from '../../../lib/site-menus';
import { STUDIO_SIDE, STUDIO_TOP } from '../../../lib/studio';

interface MenuRow {
  id: string; menu: 'top' | 'utility' | 'side'; parentId: string | null; key: string | null; label: string | null; shown: boolean;
  pageId: string | null; page: { title: string; slug: string; status: string } | null;
}
export interface PageRow { id: string; title: string; slug: string; seo: string | null; status: string; views: number; author: string; upd: string; content: string | null }
interface BannerRow { id: string; title: string; text: string; tint: string; on: boolean }
interface NoticeRow { id: string; title: string; text: string; kind: string; on: boolean; from: string | null; until: string | null }
interface Site { now: string; menus: MenuRow[]; pages: PageRow[]; banners: BannerRow[]; notices: NoticeRow[] }

type Tab = 'top' | 'side' | 'pages' | 'ban' | 'not' | 'training';
const TABS: readonly Tab[] = ['top', 'side', 'pages', 'ban', 'not', 'training'];
/** His MNT: the tab survives leaving the page and coming back. */
let lastTab: Tab = 'top';

const API = '/api/admin/cms';

/** Is this code key still one the app draws? A stored key the code has dropped is listed, and says so. */
function inCode(r: MenuRow): boolean {
  if (r.key === null) return true;
  if (r.menu === 'top') return r.key === 'rs' || STUDIO_TOP[r.key] !== undefined;
  if (r.menu === 'utility') return ['support', 'lead', 'prop', 'lib', 'notepad', 'reg'].includes(r.key);
  return r.parentId === null ? STUDIO_SIDE.some((g) => g.slug === r.key) : STUDIO_SIDE.some((g) => g.items.some((i) => i.key === r.key));
}

const nameOf = (r: MenuRow): string => r.label ?? (r.key === null ? '' : codeLabel(r.menu === 'side' ? (r.parentId === null ? 'group' : 'item') : r.menu, r.key));

export function Menus({ initialTab }: { initialTab?: string }): React.ReactElement {
  const router = useRouter();
  const { open, toast } = useLayer();
  const [tab, setTab] = useState<Tab>(() => TABS.find((x) => x === initialTab) ?? 'top');
  /* The tab last open in this browser, when the address names none — restored after hydration. On the server this
     module's memory is one process shared by every visitor, so reading it while rendering drew one admin's tab for
     the next and failed hydration (React #418, found by the 12 December crawl). */
  useEffect(() => { if (!TABS.some((x) => x === initialTab)) setTab(lastTab); }, [initialTab]);
  useEffect(() => { lastTab = tab; }, [tab]);
  const [synced, setSynced] = useState(false);
  /* Store any code item not stored yet, then read. A refusal here is read again below, with its sentence. */
  useEffect(() => {
    void send(`${API}/menus/sync`, 'POST', codeCatalogue()).then(() => setSynced(true));
  }, []);
  const [load, reload] = useRead<Site>(synced ? `${API}/site` : null);
  const pick = (t: string): void => {
    const x = TABS.find((y) => y === t);
    if (x !== undefined) setTab(x);
  };

  const site = load.state === 'ok' ? load.value : null;
  const now = site === null ? 0 : Date.parse(site.now);

  /** One write, then the page read again; the server's sentence if it refused (a dialog shows it itself). */
  const write = async (path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown, ok?: string): Promise<string | null> => {
    const r = await send(path, method, body);
    if (r.error !== null) return r.error;
    if (ok !== undefined) toast(ok);
    reload();
    return null;
  };
  /** The same from a button with no dialog: a refusal is said in the toast. */
  const act = async (path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown, ok?: string): Promise<void> => {
    const err = await write(path, method, body, ok);
    if (err !== null) toast(err);
  };
  const editPage = async (r: MenuRow | null, title: string): Promise<void> => {
    const res = await send<{ id: string }>(`${API}/pages/open`, 'POST', { title, ...(r !== null && r.key === null ? { itemId: r.id } : {}) });
    if (res.error !== null || res.value === null) { toast(res.error ?? 'The page could not be opened.'); return; }
    router.push(`/admin/pages/${res.value.id}`);
  };

  /** His rowB: ↑ ↓ Rename, then anything extra, then Delete. */
  const rowB = (r: MenuRow, extra?: React.ReactNode): React.ReactElement => (
    <>
      <Btn c="g sm" onClick={() => void act(`${API}/menus/${r.id}`, 'PATCH', { move: -1 })} testId="cms-menu-up">↑</Btn>
      <Btn c="g sm" onClick={() => void act(`${API}/menus/${r.id}`, 'PATCH', { move: 1 })} testId="cms-menu-down">↓</Btn>
      <Btn c="g sm" testId="cms-menu-rename" onClick={() => open(
        <FormModal title="Rename" fields={[{ k: 'v', l: 'New name' }]} vals={{ v: nameOf(r) }}
          save={async (o) => { const v = String(o['v'] ?? '').trim(); return v === '' ? 'Add a name' : write(`${API}/menus/${r.id}`, 'PATCH', { label: v }); }} />,
      )}>Rename</Btn>
      {extra}
      <Btn c="no sm" testId="cms-menu-delete" onClick={() => open(
        <ConfirmBox msg={`Delete "${nameOf(r)}" from the menu?`} label="Delete" onYes={() => write(`${API}/menus/${r.id}`, 'DELETE')} />,
      )}>Delete</Btn>
    </>
  );
  const sw = (r: MenuRow): React.ReactElement => (
    <Sw on={r.shown} label={`Show ${nameOf(r)} to users`}
      onChange={(v) => void act(`${API}/menus/${r.id}`, 'PATCH', { shown: v }, v ? 'Shown to users' : 'Hidden from users')} />
  );
  const editBtn = (r: MenuRow): React.ReactElement => (
    <Btn c="vi sm" i="pen" onClick={() => void editPage(r, nameOf(r))} testId="cms-menu-page">Edit page</Btn>
  );
  /** Under an item the admin added: where it goes on the site. */
  const where = (r: MenuRow): React.ReactNode => {
    if (r.key !== null) return inCode(r) ? (MENU_NOTES[r.key] ?? null) : 'Not in the app any more: not shown';
    if (r.page === null) return 'Press Edit page to write its page; it shows once that is published';
    return r.page.status === 'Published' ? `Opens /p${r.page.slug}` : `Shows once its page, ${r.page.slug}, is published`;
  };
  const add = (title: string, body: Record<string, unknown>): void => open(
    <FormModal title={title} fields={[{ k: 'v', l: 'Name' }]}
      save={async (o) => { const v = String(o['v'] ?? '').trim(); return v === '' ? 'Add a name' : write(`${API}/menus`, 'POST', { ...body, label: v }); }} />,
  );

  const counts = useMemo(() => site === null ? null : { pages: site.pages.length, ban: site.banners.length, not: site.notices.length }, [site]);
  const tabs = (
    <Tabs cur={tab} onPick={pick} tabs={[
      { k: 'top', l: 'Top menu' }, { k: 'side', l: 'Side menu' },
      { k: 'pages', l: 'Pages', ...(counts === null ? {} : { n: counts.pages }) },
      { k: 'ban', l: 'Banners', ...(counts === null ? {} : { n: counts.ban }) },
      { k: 'not', l: 'Announcements', ...(counts === null ? {} : { n: counts.not }) },
      { k: 'training', l: 'Training videos' },
    ]} />
  );

  let body: React.ReactNode;
  if (tab === 'training') {
    body = <AdminTraining />;
  } else if (load.state === 'loading' || site === null) {
    body = load.state === 'refused' ? <Note>{load.error}</Note> : <Empty>Reading the menus…</Empty>;
  } else if (tab === 'top') {
    const top = site.menus.filter((m) => m.menu === 'top');
    const util = site.menus.filter((m) => m.menu === 'utility');
    body = (
      <div data-testid="cms-menus-top">
        <p className={cx('sub')} style={{ marginBottom: 10 }}>Reorder with the arrows, rename, hide or delete any item. <b>Edit page</b> opens the full content editor (text, images, buttons) for that page, for example About us.</p>
        <div className={cx('row')} style={{ marginBottom: 10 }}><Btn c="vi" onClick={() => add('Add menu item', { menu: 'top' })} testId="cms-menu-add-top">+ Add menu item</Btn></div>
        <div className={cx('lst')}>
          {top.map((m) => (
            <div key={m.id} className={cx('li')} style={{ padding: '10px 14px', flexWrap: 'wrap' }} data-testid="cms-menu-row" data-row={m.id} data-key={m.key ?? ''}>
              <span style={{ color: colAt(0) }}><Icon n="menu" s={16} /></span><b>{nameOf(m)}</b>
              {where(m) === null ? null : <small style={{ margin: '0 0 0 8px' }}>{where(m)}</small>}
              <span className={cx('sp')} />
              {rowB(m, editBtn(m))}{sw(m)}
            </div>
          ))}
        </div>
        <h4 className={cx('ch')} style={{ marginTop: 18 }}>Utility links (top right)</h4>
        <div className={cx('row')} style={{ marginBottom: 10 }}><Btn c="g sm" onClick={() => add('Add menu item', { menu: 'utility' })} testId="cms-menu-add-utility">+ Add link</Btn></div>
        <div className={cx('lst')}>
          {util.map((m) => (
            <div key={m.id} className={cx('li')} style={{ padding: '10px 14px' }} data-testid="cms-menu-row" data-row={m.id} data-key={m.key ?? ''}>
              <b>{nameOf(m)}</b>{m.key === null || !inCode(m) ? <small style={{ margin: '0 0 0 8px' }}>{where(m)}</small> : null}
              <span className={cx('sp')} />
              {rowB(m, m.key === null ? editBtn(m) : undefined)}{sw(m)}
            </div>
          ))}
        </div>
      </div>
    );
  } else if (tab === 'side') {
    const groups = site.menus.filter((m) => m.menu === 'side' && m.parentId === null);
    body = (
      <div data-testid="cms-menus-side">
        <p className={cx('sub')} style={{ marginBottom: 10 }}>Move groups and items up or down, rename them, add new ones, or open the page behind an item to edit its content.</p>
        <div className={cx('row')} style={{ marginBottom: 6 }}><Btn c="vi" onClick={() => add('Add group', { menu: 'side' })} testId="cms-menu-add-group">+ Add group</Btn></div>
        {groups.map((g) => {
          const items = site.menus.filter((m) => m.parentId === g.id);
          return (
            <div key={g.id} className={cx('peb')} style={{ marginTop: 12 }} data-testid="cms-menu-group" data-row={g.id} data-key={g.key ?? ''}>
              <div className={cx('row')} style={{ marginBottom: 8 }}>
                <h4 className={cx('ch')} style={{ margin: 0 }}>{nameOf(g)}</h4>
                {g.key !== null && !inCode(g) ? <small>{where(g)}</small> : null}
                <span className={cx('sp')} />
                {rowB(g)}
                <Btn c="vi sm" onClick={() => add('Add menu item', { menu: 'side', parentId: g.id })} testId="cms-menu-add-item">+ Add item</Btn>
              </div>
              <div className={cx('lst')}>
                {items.length > 0 ? items.map((it) => (
                  <div key={it.id} className={cx('li')} style={{ padding: '8px 12px' }} data-testid="cms-menu-row" data-row={it.id} data-key={it.key ?? ''}>
                    <b>{nameOf(it)}</b>{it.key === null || !inCode(it) ? <small style={{ margin: '0 0 0 8px' }}>{where(it)}</small> : null}
                    <span className={cx('sp')} />
                    {rowB(it, editBtn(it))}{sw(it)}
                  </div>
                )) : <Empty>No items yet.</Empty>}
              </div>
            </div>
          );
        })}
      </div>
    );
  } else if (tab === 'pages') {
    body = <PagesTable pages={site.pages} now={now} act={act} write={write} openEditor={(id) => router.push(`/admin/pages/${id}`)} />;
  } else if (tab === 'ban') {
    const edit = (b: BannerRow | null): void => open(
      <FormModal title={b === null ? 'Add banner' : 'Edit banner'} fields={[{ k: 'title', l: 'Headline' }, { k: 'text', l: 'Line below', t: 'textarea' }]}
        vals={b === null ? {} : { title: b.title, text: b.text }}
        save={async (o) => {
          const title = String(o['title'] ?? '').trim(), text = String(o['text'] ?? '');
          if (title === '') return 'Add a headline';
          return b === null ? write(`${API}/banners`, 'POST', { title, text }) : write(`${API}/banners/${b.id}`, 'PATCH', { title, text });
        }} />,
    );
    body = (
      <div data-testid="cms-banners">
        <div className={cx('row')} style={{ marginBottom: 12 }}>
          <span className={cx('sub')}>Banners shown on the Consult us page, one full-width card at a time.</span><span className={cx('sp')} />
          <Btn c="vi" i="plus" onClick={() => edit(null)} testId="cms-banner-add">Add banner</Btn>
        </div>
        <div className={cx('lst')}>
          {site.banners.length === 0 ? <Empty>No banners yet.</Empty> : site.banners.map((b) => (
            <div key={b.id} className={cx('li')} style={{ padding: '12px 14px' }} data-testid="cms-banner" data-row={b.id}>
              <div style={{ width: 120, height: 46, borderRadius: 10, background: `linear-gradient(135deg,${b.tint},#fff)`, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.06)', flex: 'none' }} />
              <div style={{ flex: 1 }}><b>{b.title}</b><small>{b.text}</small></div>
              <Btn c="g sm" onClick={() => void act(`${API}/banners/${b.id}`, 'PATCH', { move: -1 })}>↑</Btn>
              <Btn c="g sm" onClick={() => void act(`${API}/banners/${b.id}`, 'PATCH', { move: 1 })}>↓</Btn>
              <Btn c="g sm" onClick={() => edit(b)} testId="cms-banner-edit">Edit</Btn>
              <Btn c="no sm" testId="cms-banner-delete" onClick={() => open(<ConfirmBox msg="Delete this banner?" label="Delete" onYes={() => write(`${API}/banners/${b.id}`, 'DELETE')} />)}>Delete</Btn>
              <Sw on={b.on} label={`Show "${b.title}" on Consult us`} onChange={(v) => void act(`${API}/banners/${b.id}`, 'PATCH', { shown: v }, v ? 'Shown to users' : 'Hidden from users')} />
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    body = (
      <div data-testid="cms-notices">
        <div className={cx('row')} style={{ marginBottom: 12 }}>
          <span className={cx('sub')}>Shown at the top of the Studio to every signed-in user.</span><span className={cx('sp')} />
          <Btn c="vi" i="plus" testId="cms-notice-add" onClick={() => open(
            <FormModal title="New announcement" vals={{ kind: 'Info' }}
              fields={[{ k: 'title', l: 'Title' }, { k: 'text', l: 'Text', t: 'textarea' }, { k: 'kind', l: 'Kind', t: 'select', o: ['Info', 'New', 'Promo', 'Beta'] }]}
              save={async (o) => {
                const title = String(o['title'] ?? '').trim();
                if (title === '') return 'Add a title';
                return write(`${API}/notices`, 'POST', { title, text: String(o['text'] ?? ''), kind: String(o['kind'] ?? 'Info') });
              }} />,
          )}>New announcement</Btn>
        </div>
        <div className={cx('lst')}>
          {site.notices.length === 0 ? <Empty>No announcements yet.</Empty> : site.notices.map((n) => (
            <div key={n.id} className={cx('li')} style={{ padding: '12px 14px' }} data-testid="cms-notice" data-row={n.id}>
              <Chip t={n.kind} tone="b" />
              <div style={{ flex: 1 }}>
                <b>{n.title}</b>
                <small>{n.text}{n.from === null && n.until === null ? '' : `${n.text === '' ? '' : ' · '}Shows ${n.from === null ? 'until' : `from ${dS(n.from)}${n.until === null ? '' : ' to'}`}${n.until === null ? '' : ` ${dS(n.until)}`}`}</small>
              </div>
              <Btn c="no sm" testId="cms-notice-delete" onClick={() => open(<ConfirmBox msg="Delete this announcement?" label="Delete" onYes={() => write(`${API}/notices/${n.id}`, 'DELETE')} />)}>Delete</Btn>
              <Sw on={n.on} label={`Show "${n.title}" to users`} onChange={(v) => void act(`${API}/notices/${n.id}`, 'PATCH', { shown: v }, v ? 'Shown to users' : 'Hidden from users')} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return <div className={cx('card')} data-card data-testid="cms-menus">{tabs}{body}</div>;
}

/** His Pages tab: the table, New page and Settings (pgForm), Publish and Unpublish, Edit content, and his 14 December Design page and Edit live. */
function PagesTable({ pages, now, act, write, openEditor }: {
  pages: PageRow[]; now: number; openEditor: (id: string) => void;
  act: (path: string, method: 'PATCH', body?: unknown, ok?: string) => Promise<void>;
  write: (path: string, method: 'POST' | 'PATCH', body?: unknown, ok?: string) => Promise<string | null>;
}): React.ReactElement {
  const { open } = useLayer();
  const router = useRouter();
  const form = (r: PageRow | null): void => open(
    <FormModal title={r === null ? 'New page' : 'Edit page'} sub={r === null ? 'Shown at /p/ and its address once published' : r.slug}
      fields={[{ k: 'title', l: 'Title', half: true }, { k: 'slug', l: 'Address', half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Published', 'Draft'] }, { k: 'body', l: 'Content', t: 'textarea' }]}
      vals={r === null ? { status: 'Draft', slug: '/', body: '' } : { title: r.title, slug: r.slug, status: r.status, body: r.content ?? '' }}
      save={async (o) => {
        const title = String(o['title'] ?? '').trim();
        if (title === '') return 'Add a title';
        const b = { title, slug: String(o['slug'] ?? ''), status: String(o['status'] ?? 'Draft'), content: String(o['body'] ?? '') };
        return r === null ? write(`${API}/pages`, 'POST', b, 'Saved') : write(`${API}/pages/${r.id}`, 'PATCH', b, 'Saved');
      }} testId="cms-page-form" />,
  );
  return (
    <CmsTable id="pg" name="pages" rows={pages} search={['title', 'slug']}
      filters={[{ k: 'status', l: 'Status' }, { k: 'author', l: 'Author' }]}
      add="New page" onAdd={() => form(null)} onRow={(r) => openEditor(r.id)}
      cols={[
        { k: 'title', l: 'Page', f: (r) => <Nm n={r.title} s={r.slug} /> },
        { k: 'author', l: 'Author' },
        { k: 'views', l: 'Views', a: 'right', f: (r) => fmt(r.views) },
        { k: 'upd', l: 'Updated', f: (r) => ago(r.upd, now), v: (r) => Date.parse(r.upd) },
        { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
      ]}
      actions={[
        { l: 'Edit content', i: 'pen', fn: (r) => openEditor(r.id) },
        { l: 'Design page', i: 'layers', fn: (r) => router.push(`/admin/pdesign?page=${encodeURIComponent(r.id)}`) },
        { l: 'Edit live', i: 'edit', fn: (r) => router.push(`/admin/live?page=${encodeURIComponent(r.id)}`) },
        { l: 'Settings', fn: (r) => form(r) },
        { l: 'Publish', c: 'ok', if: (r) => r.status === 'Draft', fn: (r) => void act(`${API}/pages/${r.id}`, 'PATCH', { status: 'Published' }, 'Published') },
        { l: 'Unpublish', if: (r) => r.status === 'Published', fn: (r) => void act(`${API}/pages/${r.id}`, 'PATCH', { status: 'Draft' }, 'Moved to draft') },
      ]} />
  );
}
