'use client';

/**
 * SIR'S PAGE DESIGNER (Costume CMS, 14 December: VIEWS.pdesign, SCH, pdLeft,
 * pdRight, pdDev, pdPreview), at /admin/pdesign?page=<id>.
 *
 * Top: Back, the page's title and status, Desktop / Tablet / Mobile, Undo,
 * Redo, Preview, Save draft, Publish. Left: Blocks (his palette), Layers (the
 * page's structure) and Page (details, and Look and feel). Middle: the page as
 * the site draws it, at the width chosen — full width, 768 px or 375 px. The
 * page is a size container (app/site-blocks.css), so the tablet and phone
 * frames lay the sections out exactly as a tablet and a phone do. Right: the
 * selected block's fields.
 *
 * Saving is one call (PUT /api/admin/cms/page-designer/:id) whose function
 * checks every field and leaves one audit row. Nothing reaches the site until
 * Publish; Save draft takes a published page off it.
 *
 * Blocks and their items are keyed by ids minted here and never stored
 * (the repo rule: a list keyed by its own content loses focus as you type; one
 * keyed by place sends the wrong block's state along when it moves). The
 * selected block is held by its id, not its place.
 *
 * Where this departs from his file: his Pricing, Video, Contact form, Animated
 * globe, Timeline, Numbers strip, Scrolling strip and Custom HTML are shown as
 * Coming soon, with the reason; his HTML export is not offered (a page is kept
 * as sections, never as HTML); "Show in the top menu" is left to Menus and
 * pages, which owns the menus. His "Cards from the site" is new: a grid of real
 * Design Studio designs or merchandise, drawn with those pages' cards.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';

import type { RichValue } from '../../../lib/rich-text';
import {
  BLOCK_NAMES, MAX_RECORDS, PAGE_FONTS, RECORDS_OF, asBlocks, asKind, asTheme, newBlock, newCard, newFeature, newPicture, newQuestion, newQuote,
  themeStyle, type Block, type BlockKind, type PageFont, type PageKind, type PageTheme, type RecordsOf,
} from '../../../lib/site-blocks';
import { CmsBlocks, keyedByPlace, type KeyedBlock, type SiteRecords } from '../../site/CmsBlocks';
import { send, uploadImage, useRead } from '../api';
import { Btn, Chip, Empty, Note } from '../bits';
import { cx } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { RichField } from '../RichField';
import { DesignedPageNote } from '../DesignedPageNote';
import { designedPageOf } from '../../../lib/site-words';

interface PageFull { id: string; title: string; slug: string; seo: string | null; status: string; kind: string; theme: unknown; description: string | null; blocks: unknown }
interface Ed { id: string; block: Block; itemIds: string[] }
interface Draft { title: string; slug: string; seo: string; description: string; status: string; kind: PageKind; theme: PageTheme; blocks: Ed[] }
type Dev = 'd' | 't' | 'm';

let seq = 0;
const mint = (): string => { seq += 1; return `pd${seq}`; };
const itemsOf = (b: Block): readonly unknown[] => ('items' in b ? b.items : []);
const edOf = (blocks: readonly Block[]): Ed[] => blocks.map((block) => ({ id: mint(), block, itemIds: itemsOf(block).map(() => mint()) }));
const draftOf = (p: PageFull): Draft => ({
  title: p.title, slug: p.slug, seo: p.seo ?? '', description: p.description ?? '', status: p.status, kind: asKind(p.kind),
  theme: asTheme(p.theme), blocks: edOf(asBlocks(p.blocks)),
});
/** What is saved: the page without the designer's ids. */
const savedOf = (d: Draft): string => JSON.stringify({ t: d.title, s: d.slug, o: d.seo, n: d.description, th: d.theme, b: d.blocks.map((e) => e.block) });
const clone = (d: Draft): Draft => JSON.parse(JSON.stringify(d)) as Draft;

/** His palette (SCH), in his groups and order, with only the blocks the site can really draw. */
const PALETTE: [string, BlockKind[]][] = [
  ['Basics', ['hero', 'text', 'image', 'button', 'split']],
  ['Content', ['cards', 'features', 'quotes', 'gallery', 'faq', 'cta', 'records']],
  ['Layout', ['spacer', 'divider']],
];
/** His blocks that need something the site does not have. Shown, never faked. */
const SOON: [string, string][] = [
  ['pricing', 'Pricing'], ['video', 'Video'], ['form', 'Contact form'], ['globe', 'Animated globe'],
  ['timeline', 'Timeline'], ['counters', 'Numbers strip'], ['marquee', 'Scrolling strip'], ['embed', 'Custom HTML'],
];
const DEVS: [Dev, string, string][] = [['d', 'Desktop', 'Desktop · full width'], ['t', 'Tablet', 'Tablet · 768 px'], ['m', 'Mobile', 'Mobile · 375 px']];
const WIDTH: Record<Dev, string> = { d: '100%', t: '768px', m: '375px' };

/** A short line saying what a block holds, for the Layers list. */
function summary(b: Block): string {
  const t = b.t === 'hero' ? b.title : b.t === 'button' ? b.label : b.t === 'image' ? b.cap : b.t === 'spacer' ? `${b.px} px`
    : b.t === 'divider' ? '' : b.t === 'records' ? `${RECORDS_OF[b.of]}, ${b.ids.length}` : b.h;
  return t.length > 28 ? `${t.slice(0, 27)}…` : t;
}

function Text({ l, v, onChange, onFocus, testId, area }: { l: string; v: string; onChange: (v: string) => void; onFocus: () => void; testId?: string; area?: boolean }): React.ReactElement {
  const id = useId();
  return (
    <div className={cx('pd-f')}>
      <label htmlFor={id}>{l}</label>
      {area === true
        ? <textarea id={id} rows={4} value={v} onFocus={onFocus} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
        : <input id={id} type="text" value={v} onFocus={onFocus} onChange={(e) => onChange(e.target.value)} data-testid={testId} />}
    </div>
  );
}

function Choose<T extends string>({ l, v, opts, onChange, testId }: { l: string; v: T; opts: readonly (readonly [T, string])[]; onChange: (v: T) => void; testId?: string }): React.ReactElement {
  const id = useId();
  return (
    <div className={cx('pd-f')}>
      <label htmlFor={id}>{l}</label>
      <select id={id} value={v} data-testid={testId} onChange={(e) => { const o = opts.find(([k]) => k === e.target.value); if (o !== undefined) onChange(o[0]); }}>
        {opts.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
      </select>
    </div>
  );
}

/** His image field: the thumbnail, Upload, and back to none. The picture is stored in the CMS image store. */
function Picture({ l, v, onChange, testId }: { l: string; v: string; onChange: (v: string) => void; testId?: string }): React.ReactElement {
  const { toast } = useLayer();
  const [busy, setBusy] = useState(false);
  return (
    <div className={cx('pdimg')}>
      <span>{l}</span>
      <div className={cx('row')} style={{ gap: 8 }}>
        <div className={cx('pdth')}>{v !== '' ? <img src={v} alt="" /> : <Icon n="image" s={16} />}</div>
        <div style={{ flex: 1, display: 'grid', gap: 5 }}>
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} aria-label={l} data-testid={testId} onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f === undefined) return;
            setBusy(true);
            void uploadImage(f, 'page').then((r) => {
              setBusy(false);
              if (r.error !== null) { toast(r.error); return; }
              if (r.url === null) { toast('The picture was stored, but has no address to show it at.'); return; }
              onChange(r.url);
            });
          }} />
          {v !== '' ? <Btn c="g sm" onClick={() => onChange('')}>Remove the picture</Btn> : <small className={cx('pd-mu')}>No picture: none is drawn on the site.</small>}
        </div>
      </div>
    </div>
  );
}

export function PageDesigner({ pageId, records }: { pageId: string; records: SiteRecords }): React.ReactElement {
  const router = useRouter();
  const { open, close, toast } = useLayer();
  const [load] = useRead<PageFull>(`/api/admin/cms/page-designer/${encodeURIComponent(pageId)}`);
  const [d, setD] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<'blocks' | 'layers' | 'page'>('blocks');
  const [dev, setDev] = useState<Dev>('d');
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<Draft[]>([]);
  const [fut, setFut] = useState<Draft[]>([]);
  /** Bumped by Undo and Redo, so the formatted fields redraw from the restored words. */
  const [gen, setGen] = useState(0);
  const [drag, setDrag] = useState<BlockKind | null>(null);
  const typing = useRef(false);
  const current = useRef<Draft | null>(null);
  current.current = d;

  useEffect(() => {
    if (load.state !== 'ok' || current.current !== null) return;
    const first = draftOf(load.value);
    setD(first);
    setSaved(savedOf(first));
  }, [load]);

  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const designed = load.state === 'ok' ? designedPageOf(load.value.slug) : null;
  if (designed !== null && load.state === 'ok') return <DesignedPageNote id={load.value.id} title={load.value.title} designed={designed} />;
  if (d === null) return <Empty>Opening the page…</Empty>;

  const changed = savedOf(d) !== saved;
  const remember = (): void => {
    const now = current.current;
    if (now === null) return;
    setHist((h) => [...h.slice(-59), clone(now)]);
    setFut([]);
  };
  /** A discrete change (add, move, delete, a choice): one step of Undo each. */
  const act = (f: (x: Draft) => Draft): void => { remember(); typing.current = false; setD((x) => (x === null ? x : f(x))); };
  /** Typing: one step of Undo for each run of typing in one field. */
  const type = (f: (x: Draft) => Draft): void => {
    if (!typing.current) { remember(); typing.current = true; }
    setD((x) => (x === null ? x : f(x)));
  };
  const focus = (): void => { typing.current = false; };
  const undo = (redo: boolean): void => {
    const from = redo ? fut : hist;
    const last = from[from.length - 1];
    if (last === undefined || current.current === null) return;
    const now = clone(current.current);
    if (redo) { setFut(from.slice(0, -1)); setHist((h) => [...h, now]); } else { setHist(from.slice(0, -1)); setFut((f) => [...f, now]); }
    typing.current = false;
    setD(last);
    setGen((g) => g + 1);
    if (sel !== null && !last.blocks.some((e) => e.id === sel)) setSel(null);
  };

  const patch = (bid: string, f: (b: Block) => Block, how: 'type' | 'act' = 'type'): void =>
    (how === 'act' ? act : type)((x) => ({ ...x, blocks: x.blocks.map((e) => (e.id === bid ? { ...e, block: f(e.block) } : e)) }));
  const add = (k: BlockKind, before?: string): void => {
    const [e] = edOf([newBlock(k)]);
    if (e === undefined) return;
    act((x) => {
      const at = before !== undefined ? x.blocks.findIndex((b) => b.id === before)
        : sel !== null ? x.blocks.findIndex((b) => b.id === sel) + 1 : x.blocks.length;
      const i = at < 0 ? x.blocks.length : at;
      return { ...x, blocks: [...x.blocks.slice(0, i), e, ...x.blocks.slice(i)] };
    });
    setSel(e.id);
    setTab('blocks');
  };
  const move = (bid: string, step: -1 | 1): void => act((x) => {
    const i = x.blocks.findIndex((e) => e.id === bid), j = i + step;
    if (i < 0 || j < 0 || j >= x.blocks.length) return x;
    const out = x.blocks.slice();
    const a = out[i], b = out[j];
    if (a === undefined || b === undefined) return x;
    out[i] = b; out[j] = a;
    return { ...x, blocks: out };
  });
  const duplicate = (bid: string): void => {
    const id = mint();
    act((x) => {
      const i = x.blocks.findIndex((e) => e.id === bid);
      const e = x.blocks[i];
      if (e === undefined) return x;
      const copy: Ed = { id, block: JSON.parse(JSON.stringify(e.block)) as Block, itemIds: e.itemIds.map(() => mint()) };
      return { ...x, blocks: [...x.blocks.slice(0, i + 1), copy, ...x.blocks.slice(i + 1)] };
    });
    setSel(id);
  };
  const remove = (bid: string): void => { act((x) => ({ ...x, blocks: x.blocks.filter((e) => e.id !== bid) })); setSel(null); };

  /* ── a block's items (cards, features, quotes, pictures, questions), found by their minted ids ── */
  const withItems = (b: Block, items: readonly unknown[]): Block => ({ ...b, items } as Block);
  const setItem = (bid: string, iid: string, fields: Record<string, unknown>): void => type((x) => ({
    ...x, blocks: x.blocks.map((e) => {
      if (e.id !== bid) return e;
      const j = e.itemIds.indexOf(iid);
      return { ...e, block: withItems(e.block, itemsOf(e.block).map((it, k) => (k === j ? { ...(it as object), ...fields } : it))) };
    }),
  }));
  const setItemNow = (bid: string, iid: string, fields: Record<string, unknown>): void => { typing.current = false; remember(); setItem(bid, iid, fields); typing.current = false; };
  const addItem = (bid: string): void => act((x) => ({
    ...x, blocks: x.blocks.map((e) => {
      if (e.id !== bid) return e;
      const b = e.block;
      const fresh = b.t === 'cards' ? newCard() : b.t === 'faq' ? newQuestion() : b.t === 'features' ? newFeature() : b.t === 'quotes' ? newQuote() : newPicture();
      return { ...e, block: withItems(b, [...itemsOf(b), fresh]), itemIds: [...e.itemIds, mint()] };
    }),
  }));
  const moveItem = (bid: string, iid: string, step: -1 | 1): void => act((x) => ({
    ...x, blocks: x.blocks.map((e) => {
      if (e.id !== bid) return e;
      const i = e.itemIds.indexOf(iid), j = i + step;
      const items = itemsOf(e.block).slice(), ids = e.itemIds.slice();
      if (i < 0 || j < 0 || j >= items.length) return e;
      [items[i], items[j]] = [items[j], items[i]];
      [ids[i], ids[j]] = [ids[j] ?? '', ids[i] ?? ''];
      return { ...e, block: withItems(e.block, items), itemIds: ids };
    }),
  }));
  const removeItem = (bid: string, iid: string): void => act((x) => ({
    ...x, blocks: x.blocks.map((e) => {
      if (e.id !== bid) return e;
      const j = e.itemIds.indexOf(iid);
      return { ...e, block: withItems(e.block, itemsOf(e.block).filter((_, k) => k !== j)), itemIds: e.itemIds.filter((v) => v !== iid) };
    }),
  }));

  const save = async (status: 'Published' | 'Draft'): Promise<void> => {
    setBusy(true);
    const r = await send(`/api/admin/cms/page-designer/${encodeURIComponent(pageId)}`, 'PUT', {
      title: d.title, slug: d.slug, seo: d.seo, description: d.description, theme: d.theme, blocks: d.blocks.map((e) => e.block), status,
    });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    const next = { ...d, status };
    setD(next);
    setSaved(savedOf(next));
    toast(status === 'Published' ? 'Published. Live on the site' : 'Saved as draft');
  };
  const back = (): void => {
    const go = (): void => router.push(d.kind === 'page' ? '/admin/menus' : '/admin/cpages');
    if (!changed) { go(); return; }
    open(<ConfirmBox msg="Your changes are not saved. Leave the designer without them?" label="Leave without saving" onYes={async () => { go(); return null; }} />);
  };
  const preview = (start: Dev): void => open(
    <Preview title={d.title} slug={d.slug} theme={d.theme} blocks={d.blocks.map((e) => ({ key: e.id, block: e.block, itemKeys: e.itemIds }))} records={records} start={start} />,
  );

  const page = (): React.ReactElement => {
    const set = (k: 'title' | 'slug' | 'seo' | 'description') => (v: string): void => type((x) => ({ ...x, [k]: v }));
    const look = (k: keyof PageTheme, v: string | undefined): void => act((x) => {
      const theme: PageTheme = { ...x.theme };
      if (v === undefined) delete theme[k];
      else if (k === 'font') { const f = (Object.keys(PAGE_FONTS) as PageFont[]).find((n) => n === v); if (f !== undefined) theme.font = f; }
      else theme[k] = v;
      return { ...x, theme };
    });
    return (
      <>
        <div className={cx('pdg')}>Page details</div>
        <div className={cx('pdfm')}>
          <Text l="Title" v={d.title} onChange={set('title')} onFocus={focus} testId="pd-page-title" />
          <Text l="Address" v={d.slug} onChange={set('slug')} onFocus={focus} testId="pd-page-slug" />
          <Text l="Search title (SEO)" v={d.seo} onChange={set('seo')} onFocus={focus} testId="pd-page-seo" />
          <Text l="Search description" v={d.description} onChange={set('description')} onFocus={focus} area testId="pd-page-desc" />
          <small className={cx('pd-mu')}>Save draft and Publish set the status. To show this page in a menu, add it in Menus and pages.</small>
        </div>
        <div className={cx('pdg')}>Look and feel</div>
        <div className={cx('pdfm')}>
          <div className={cx('pd-f')}><label htmlFor="pd-accent">Accent colour</label>
            <input id="pd-accent" type="color" value={d.theme.accent ?? '#6a4fd0'} onChange={(e) => look('accent', e.target.value)} data-testid="pd-accent" /></div>
          <div className={cx('pd-f')}><label htmlFor="pd-bg">Page background</label>
            <input id="pd-bg" type="color" value={d.theme.bg ?? '#ffffff'} onChange={(e) => look('bg', e.target.value)} data-testid="pd-bg" /></div>
          <Choose l="Font" v={d.theme.font ?? 'Inter'} opts={(Object.keys(PAGE_FONTS) as PageFont[]).map((f) => [f, f] as const)} onChange={(v) => look('font', v)} testId="pd-font" />
          <Btn c="g sm" disabled={Object.keys(d.theme).length === 0} onClick={() => act((x) => ({ ...x, theme: {} }))} testId="pd-look-reset">Use the site’s own look</Btn>
        </div>
      </>
    );
  };

  const items = (e: Ed, what: string, add: string, one: (it: Record<string, unknown>, iid: string) => React.ReactNode): React.ReactElement => {
    const list = itemsOf(e.block);
    return (
      <div className={cx('pdrep')}>
        <span>{`${what} (${list.length})`}</span>
        {list.map((it, j) => {
          const iid = e.itemIds[j] ?? `${e.id}-${j}`;
          return (
            <div key={iid} className={cx('pdri')} data-testid="pd-item">
              <div className={cx('row')} style={{ marginBottom: 6 }}>
                <b>{`${add} ${j + 1}`}</b><span className={cx('sp')} />
                <Btn c="g sm" onClick={() => moveItem(e.id, iid, -1)} title={`Move this ${add.toLowerCase()} up`}>↑</Btn>
                <Btn c="g sm" onClick={() => moveItem(e.id, iid, 1)} title={`Move this ${add.toLowerCase()} down`}>↓</Btn>
                <Btn c="no sm" onClick={() => removeItem(e.id, iid)} title={`Remove this ${add.toLowerCase()}`}>×</Btn>
              </div>
              {one(it as Record<string, unknown>, iid)}
            </div>
          );
        })}
        <Btn c="g sm" onClick={() => addItem(e.id)} testId="pd-add-item">{`+ Add ${add.toLowerCase()}`}</Btn>
      </div>
    );
  };
  const s = (o: Record<string, unknown>, k: string): string => (typeof o[k] === 'string' ? o[k] as string : '');

  const fields = (e: Ed): React.ReactNode => {
    const b = e.block;
    const set = (k: string) => (v: string): void => patch(e.id, (x) => ({ ...x, [k]: v } as Block));
    const setNow = (k: string) => (v: string): void => patch(e.id, (x) => ({ ...x, [k]: v } as Block), 'act');
    const rich = (k: string, v: RichValue): void => patch(e.id, (x) => ({ ...x, [k]: v.text, [`${k}Rich`]: v.rich } as Block));
    switch (b.t) {
      case 'hero': return <>
        <Text l="Heading" v={b.title} onChange={set('title')} onFocus={focus} testId="pdf-title" />
        <RichField key={`${e.id}-sub-${gen}`} l="Text" text={b.sub} rich={b.subRich} onChange={(v) => rich('sub', v)} testId="pdf-sub" />
        <Picture l="Image" v={b.img} onChange={setNow('img')} testId="pdf-img" />
        <Text l="Button label" v={b.btn} onChange={set('btn')} onFocus={focus} testId="pdf-btn" />
        <Text l="Button link" v={b.link} onChange={set('link')} onFocus={focus} testId="pdf-link" />
      </>;
      case 'text': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        <RichField key={`${e.id}-body-${gen}`} l="Text" text={b.body} rich={b.bodyRich} onChange={(v) => rich('body', v)} testId="pdf-body" />
      </>;
      case 'image': return <><Picture l="Image" v={b.img} onChange={setNow('img')} testId="pdf-img" /><Text l="Caption" v={b.cap} onChange={set('cap')} onFocus={focus} testId="pdf-cap" /></>;
      case 'button': return <>
        <Text l="Label" v={b.label} onChange={set('label')} onFocus={focus} testId="pdf-label" />
        <Text l="Link" v={b.link} onChange={set('link')} onFocus={focus} testId="pdf-link" />
        <Choose l="Alignment" v={b.align} opts={[['center', 'Centered'], ['left', 'Left'], ['right', 'Right']] as const} onChange={setNow('align')} testId="pdf-align" />
      </>;
      case 'split': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        <Text l="Text" v={b.body} onChange={set('body')} onFocus={focus} area testId="pdf-body" />
        <Picture l="Image" v={b.img} onChange={setNow('img')} testId="pdf-img" />
        <Text l="Button label" v={b.btn} onChange={set('btn')} onFocus={focus} testId="pdf-btn" />
        <Text l="Button link" v={b.link} onChange={set('link')} onFocus={focus} testId="pdf-link" />
        <Choose l="Layout" v={b.side} opts={[['right', 'Image right'], ['left', 'Image left']] as const} onChange={setNow('side')} testId="pdf-side" />
      </>;
      case 'cards': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        {items(e, 'Cards', 'Card', (it, iid) => <>
          <Picture l="Image" v={s(it, 'img')} onChange={(v) => setItemNow(e.id, iid, { img: v })} />
          <Text l="Tag" v={s(it, 'tag')} onChange={(v) => setItem(e.id, iid, { tag: v })} onFocus={focus} />
          <Text l="Title" v={s(it, 'title')} onChange={(v) => setItem(e.id, iid, { title: v })} onFocus={focus} testId="pdf-item-title" />
          <RichField key={`${iid}-text-${gen}`} l="Text" text={s(it, 'text')} rich={b.items[e.itemIds.indexOf(iid)]?.textRich}
            onChange={(v) => setItem(e.id, iid, { text: v.text, textRich: v.rich })} />
        </>)}
      </>;
      case 'features': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        <Text l="Text under heading" v={b.sub} onChange={set('sub')} onFocus={focus} area />
        {items(e, 'Features', 'Feature', (it, iid) => <>
          <Text l="Symbol" v={s(it, 'icon')} onChange={(v) => setItem(e.id, iid, { icon: v.slice(0, 4) })} onFocus={focus} />
          <Text l="Title" v={s(it, 'title')} onChange={(v) => setItem(e.id, iid, { title: v })} onFocus={focus} testId="pdf-item-title" />
          <Text l="Text" v={s(it, 'text')} onChange={(v) => setItem(e.id, iid, { text: v })} onFocus={focus} area />
        </>)}
      </>;
      case 'quotes': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        <small className={cx('pd-mu')}>Only quotes people really gave. An empty quote is not drawn on the site.</small>
        {items(e, 'Quotes', 'Quote', (it, iid) => <>
          <Text l="Quote" v={s(it, 'q')} onChange={(v) => setItem(e.id, iid, { q: v })} onFocus={focus} area testId="pdf-item-q" />
          <Text l="Name" v={s(it, 'name')} onChange={(v) => setItem(e.id, iid, { name: v })} onFocus={focus} />
          <Text l="Role" v={s(it, 'role')} onChange={(v) => setItem(e.id, iid, { role: v })} onFocus={focus} />
        </>)}
      </>;
      case 'gallery': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        {items(e, 'Pictures', 'Picture', (it, iid) => <>
          <Picture l="Image" v={s(it, 'img')} onChange={(v) => setItemNow(e.id, iid, { img: v })} />
          <Text l="Caption" v={s(it, 'cap')} onChange={(v) => setItem(e.id, iid, { cap: v })} onFocus={focus} />
        </>)}
      </>;
      case 'faq': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        {items(e, 'Questions', 'Question', (it, iid) => <>
          <Text l="Question" v={s(it, 'q')} onChange={(v) => setItem(e.id, iid, { q: v })} onFocus={focus} />
          <RichField key={`${iid}-a-${gen}`} l="Answer" text={s(it, 'a')} rich={b.items[e.itemIds.indexOf(iid)]?.aRich}
            onChange={(v) => setItem(e.id, iid, { a: v.text, aRich: v.rich })} />
        </>)}
      </>;
      case 'cta': return <>
        <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
        <Text l="Button label" v={b.btn} onChange={set('btn')} onFocus={focus} testId="pdf-btn" />
        <Text l="Button link" v={b.link} onChange={set('link')} onFocus={focus} testId="pdf-link" />
      </>;
      case 'spacer': return (
        <div className={cx('pd-f')}>
          <label htmlFor={`${e.id}-px`}>Height in pixels</label>
          <input id={`${e.id}-px`} type="number" min={8} max={240} step={4} value={b.px} data-testid="pdf-px"
            onChange={(ev) => { const n = Math.round(Number(ev.target.value)); if (Number.isFinite(n)) patch(e.id, () => ({ t: 'spacer', px: Math.min(240, Math.max(8, n)) }), 'act'); }} />
        </div>
      );
      case 'divider': return <small className={cx('pd-mu')}>Nothing to edit on this block.</small>;
      case 'records': return <RecordsFields e={e} b={b} records={records} set={set} focus={focus}
        pick={(of, ids) => patch(e.id, (x) => (x.t === 'records' ? { ...x, of, ids } : x), 'act')} />;
    }
  };

  const selected = d.blocks.find((e) => e.id === sel) ?? null;
  const devLabel = DEVS.find(([k]) => k === dev)?.[2] ?? '';

  return (
    <div className={cx('pdw')} data-testid="pd" data-page={pageId}>
      <div className={cx('pdbar')}>
        <Btn c="g sm" onClick={back} testId="pd-back">← Back</Btn>
        <b className={cx('pdtt')} data-testid="pd-title">{d.title}</b>
        <span data-testid="pd-status"><Chip t={d.status} /></span>
        {changed ? <span data-testid="pd-unsaved"><Chip t="Unsaved changes" tone="a" /></span> : null}
        <span className={cx('sp')} />
        <div className={cx('seg')} role="group" aria-label="Screen size">
          {DEVS.map(([k, name]) => <button key={k} type="button" className={dev === k ? cx('on') : undefined} aria-pressed={dev === k} onClick={() => setDev(k)} data-testid={`pd-dev-${k}`}>{name}</button>)}
        </div>
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => undo(false)} disabled={hist.length === 0} title="Undo" testId="pd-undo">↶ Undo</Btn>
        <Btn c="g sm" onClick={() => undo(true)} disabled={fut.length === 0} title="Redo" testId="pd-redo">↷ Redo</Btn>
        <Btn c="g sm" i="eye" onClick={() => preview(dev)} testId="pd-preview">Preview</Btn>
        <Btn c="g sm" onClick={() => void save('Draft')} disabled={busy} testId="pd-draft">Save draft</Btn>
        <Btn c="vi sm" onClick={() => void save('Published')} disabled={busy} testId="pd-publish">Publish</Btn>
      </div>
      <div className={cx('pdmain')}>
        <aside className={cx('pdl')}>
          <div className={cx('pdtabs')} role="tablist">
            {([['blocks', 'Blocks'], ['layers', 'Layers'], ['page', 'Page']] as const).map(([k, name]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? cx('on') : undefined} onClick={() => setTab(k)} data-testid={`pd-tab-${k}`}>{name}</button>
            ))}
          </div>
          <div className={cx('pdlb')}>
            {tab === 'blocks' ? <>
              {PALETTE.map(([g, kinds]) => (
                <div key={g}>
                  <div className={cx('pdg')}>{g}</div>
                  <div className={cx('pdpal')}>
                    {kinds.map((k) => (
                      <button key={k} type="button" className={cx('pdtile')} draggable onClick={() => add(k)} data-testid={`pd-add-${k}`}
                        onDragStart={(ev) => { setDrag(k); ev.dataTransfer.effectAllowed = 'copy'; ev.dataTransfer.setData('text/plain', k); }}
                        onDragEnd={() => setDrag(null)}>
                        {BLOCK_NAMES[k]}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className={cx('pdg')}>Coming soon</div>
              <div className={cx('pdpal')}>
                {SOON.map(([k, name]) => <button key={k} type="button" className={cx('pdtile soon')} disabled data-testid={`pd-soon-${k}`}>{name}<small>Coming soon</small></button>)}
              </div>
              <p className={cx('pd-mu')} style={{ margin: '8px 2px 0' }}>
                These need what the site does not have yet: plans people can buy, a video host, somewhere to send a form, figures the site keeps, or HTML, which a page never stores.
              </p>
            </> : tab === 'layers' ? <>
              <div className={cx('pdg')}>Page structure</div>
              {d.blocks.length === 0 ? <Empty>No blocks yet</Empty> : d.blocks.map((e) => (
                <div key={e.id} className={cx(sel === e.id ? 'pdly on' : 'pdly')} data-testid="pd-layer" data-kind={e.block.t}>
                  <button type="button" className={cx('pdly-b')} onClick={() => setSel(e.id)} aria-pressed={sel === e.id}>
                    <b>{BLOCK_NAMES[e.block.t]}</b><small>{summary(e.block)}</small>
                  </button>
                  <Btn c="g sm" onClick={() => move(e.id, -1)} title="Move up">↑</Btn>
                  <Btn c="g sm" onClick={() => move(e.id, 1)} title="Move down">↓</Btn>
                </div>
              ))}
            </> : page()}
          </div>
        </aside>
        <div className={cx('pdc')}>
          <div className={cx('pdsz')} data-testid="pd-size">{devLabel}</div>
          <div className={cx('pdstage')}>
            <div className={cx(`pdfrw ${dev}`)} style={{ width: WIDTH[dev] }} data-testid="pd-frame" data-dev={dev}
              onDragOver={(ev) => { if (drag !== null) ev.preventDefault(); }}
              onDrop={(ev) => { if (drag === null) return; ev.preventDefault(); const k = drag; setDrag(null); add(k); }}>
              <div className={cx('pepv')} data-look="" style={themeStyle(d.theme) as CSSProperties} data-testid="pd-canvas"
                onClickCapture={(ev) => { if ((ev.target as HTMLElement).closest('a') !== null) ev.preventDefault(); }}>
                {d.blocks.length === 0 ? <div className={cx('pd-empty')}>This page is empty. Add a block from the left, or drag one here.</div> : d.blocks.map((e) => (
                  <div key={e.id} className={cx(sel === e.id ? 'pd-b sel' : 'pd-b')} data-testid="pd-block" data-kind={e.block.t} data-sel={sel === e.id ? 'true' : 'false'}
                    data-name={BLOCK_NAMES[e.block.t]} onClick={() => setSel(e.id)}
                    onDragOver={(ev) => { if (drag !== null) { ev.preventDefault(); ev.stopPropagation(); } }}
                    onDrop={(ev) => { if (drag === null) return; ev.preventDefault(); ev.stopPropagation(); const k = drag; setDrag(null); add(k, e.id); }}>
                    <CmsBlocks blocks={[{ key: e.id, block: e.block, itemKeys: e.itemIds }]} site={false} records={records} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <aside className={cx('pdr')} data-testid="pd-props">
          {selected === null ? (
            <div className={cx('pdhint')}><b>Click any block on the canvas</b><p>…to edit its text, pictures and links here. Use the Desktop, Tablet and Mobile buttons above to check every screen size.</p></div>
          ) : <>
            <div className={cx('pdrh')}>
              <b>{BLOCK_NAMES[selected.block.t]}</b><span className={cx('sp')} />
              <Btn c="g sm" onClick={() => move(selected.id, -1)} title="Move up" testId="pd-up">↑</Btn>
              <Btn c="g sm" onClick={() => move(selected.id, 1)} title="Move down" testId="pd-down">↓</Btn>
              <Btn c="g sm" onClick={() => duplicate(selected.id)} testId="pd-dup">Duplicate</Btn>
              <Btn c="no sm" onClick={() => remove(selected.id)} testId="pd-del">Delete</Btn>
            </div>
            <div className={cx('pdfm')} key={selected.id}>{fields(selected)}</div>
          </>}
        </aside>
      </div>
    </div>
  );
}

/** His "Cards from the site": which page's records, and which of them, chosen by id and kept in the order chosen. */
function RecordsFields({ e, b, records, set, focus, pick }: {
  e: Ed; b: Extract<Block, { t: 'records' }>; records: SiteRecords; set: (k: string) => (v: string) => void; focus: () => void;
  pick: (of: RecordsOf, ids: string[]) => void;
}): React.ReactElement {
  const list: { id: string; name: string; ref: string }[] | null = b.of === 'ds'
    ? records.ds?.map((r) => ({ id: r.id, name: r.title, ref: r.ref })) ?? null
    : records.merch?.map((r) => ({ id: r.id, name: r.name, ref: r.ref })) ?? null;
  const gone = list === null ? 0 : b.ids.filter((id) => !list.some((r) => r.id === id)).length;
  const toggle = (id: string, on: boolean): void => pick(b.of, on ? [...b.ids, id] : b.ids.filter((x) => x !== id));
  return <>
    <Text l="Heading" v={b.h} onChange={set('h')} onFocus={focus} testId="pdf-h" />
    <Choose l="Show" v={b.of} opts={[['ds', RECORDS_OF.ds], ['merch', RECORDS_OF.merch]] as const} onChange={(v) => pick(v, [])} testId="pdf-of" />
    <div className={cx('pdrep')} data-testid="pdf-records">
      <span>{`Chosen (${b.ids.length} of up to ${MAX_RECORDS}), shown in this order`}</span>
      {list === null ? <small className={cx('pd-mu')}>{`The ${RECORDS_OF[b.of].toLowerCase()} could not be read just now.`}</small>
        : list.length === 0 ? <small className={cx('pd-mu')}>{`There are no published ${RECORDS_OF[b.of].toLowerCase()} yet.`}</small>
          : list.map((r) => {
            const on = b.ids.includes(r.id);
            return (
              <label key={r.id} className={cx('pd-rec')}>
                <input type="checkbox" checked={on} disabled={!on && b.ids.length >= MAX_RECORDS} onChange={(ev) => toggle(r.id, ev.target.checked)} data-testid={`pd-rec-${r.id}`} />
                <span>{r.name}</span><small>{r.ref}</small>
              </label>
            );
          })}
      {gone > 0 ? <small className={cx('pd-mu')}>{`${gone} chosen ${gone === 1 ? 'is' : 'are'} no longer published, and ${gone === 1 ? 'is' : 'are'} not drawn.`}</small> : null}
    </div>
    <small className={cx('pd-mu')} key={e.id}>Visitors see these as the Design Studio library and the merchandise catalogue show them, in the card design saved in Profile cards. Visitors who are not signed in are asked to sign in.</small>
  </>;
}

/** His device preview (pdPreview): the page as the site draws it, at each screen's width. */
function Preview({ title, slug, theme, blocks, records, start, onDesign }: {
  title: string; slug: string; theme: PageTheme; blocks: readonly KeyedBlock[]; records: SiteRecords; start: Dev; onDesign?: () => void;
}): React.ReactElement {
  const { close } = useLayer();
  const [dev, setDev] = useState<Dev>(start);
  return (
    <Modal title={`Preview · ${title}`} sub="See exactly how this page looks on each screen" testId="pd-preview-modal"
      foot={<>{onDesign !== undefined ? <Btn onClick={onDesign} testId="pd-preview-design">Open in designer</Btn> : null}<Btn c="vi" onClick={close}>Close</Btn></>}>
      <div className={cx('row')} style={{ marginBottom: 12, gap: 10 }}>
        <div className={cx('seg')} role="group" aria-label="Screen size">
          {DEVS.map(([k, name]) => <button key={k} type="button" className={dev === k ? cx('on') : undefined} aria-pressed={dev === k} onClick={() => setDev(k)} data-testid={`pd-pv-${k}`}>{name}</button>)}
        </div>
        <span className={cx('sp')} /><small className={cx('pd-mu')}>{slug}</small>
      </div>
      <div className={cx('pdpvs')}>
        <div className={cx('pdpvf')} style={{ width: WIDTH[dev] }} data-testid="pd-preview-frame" data-dev={dev}
          onClickCapture={(ev) => { if ((ev.target as HTMLElement).closest('a') !== null) ev.preventDefault(); }}>
          <div className={cx('pepv')} data-look="" style={themeStyle(theme) as CSSProperties}>
            {blocks.length === 0 ? <div className={cx('pd-empty')}>This page is empty.</div> : <CmsBlocks blocks={blocks} site records={records} />}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** His Preview from a list (Content pages): the saved page, read by its id. */
export function PagePreview({ pageId, records }: { pageId: string; records: SiteRecords }): React.ReactElement {
  const router = useRouter();
  const { close } = useLayer();
  const [load] = useRead<PageFull>(`/api/admin/cms/page-designer/${encodeURIComponent(pageId)}`);
  if (load.state !== 'ok') {
    return <Modal title="Preview" testId="pd-preview-modal">{load.state === 'refused' ? <Note>{load.error}</Note> : <Empty>Opening the page…</Empty>}</Modal>;
  }
  const p = load.value;
  return (
    <Preview title={p.title} slug={p.slug} theme={asTheme(p.theme)} blocks={keyedByPlace(asBlocks(p.blocks))} records={records} start="d"
      onDesign={() => { close(); router.push(`/admin/pdesign?page=${encodeURIComponent(pageId)}`); }} />
  );
}
