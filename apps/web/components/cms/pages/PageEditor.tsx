'use client';

/**
 * SIR'S PAGE EDITOR (design/uploads/costume-cms-7dec.html: VIEWS.pageedit,
 * peBlock, pePv, BLK and their handlers), at /admin/pages/<id>.
 *
 * Left, the content: the page's title, address and search title, then each
 * section with his fields, ↑ ↓ and Delete, its cards or questions (add,
 * remove), pictures, and "+ Add section". Right, the live preview, drawn as
 * the site draws a published page (components/site/CmsBlocks.tsx). Top: Back,
 * Discard changes, Save and publish, Save as draft — his words, his toasts.
 *
 * Sections and their cards are keyed by ids minted here and never stored
 * (CLAUDE.md: a list keyed by its own content loses focus as you type, and one
 * keyed by place sends the wrong section's state along when it moves).
 *
 * Where this departs from his file: his note says changes live for the
 * session only; here they are saved, so the note says what saving does. His
 * picture is read into the page; here it is stored (the CMS's image store)
 * and the section keeps its address.
 *
 * The four long texts (the hero's text, a text section's text, a card's text,
 * an answer) are rich fields (components/cms/RichField.tsx): fonts, sizes, bold,
 * italic, underline, colour, links, lists, subheadings and alignment, kept as a
 * document beside the words (lib/rich-text.ts), never as HTML. Headings, labels,
 * captions and links stay plain. A card or answer is found by its minted id when
 * its text changes, not by its place in the list.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import type { RichValue } from '../../../lib/rich-text';
import { BLOCK_KINDS, BLOCK_NAMES, asBlocks, newBlock, newCard, newQuestion, type Block, type BlockKind, type CardItem, type FaqItem } from '../../../lib/site-blocks';
import { CmsBlocks } from '../../site/CmsBlocks';
import { send, uploadImage, useRead } from '../api';
import { Btn, Chip, Empty, Note } from '../bits';
import { cx } from '../format';
import { Icon } from '../icons';
import { useLayer } from '../layer';
import { RichField } from '../RichField';
import { DesignedPageNote } from '../DesignedPageNote';
import { designedPageOf } from '../../../lib/site-words';

interface PageFull { id: string; title: string; slug: string; seo: string | null; status: string; blocks: unknown }
interface Ed { id: string; block: Block; itemIds: string[] }
interface Draft { title: string; slug: string; seo: string; status: string; blocks: Ed[] }

let seq = 0;
const mint = (): string => { seq += 1; return `pe${seq}`; };
const edOf = (blocks: readonly Block[]): Ed[] => blocks.map((block) => ({ id: mint(), block, itemIds: 'items' in block ? block.items.map(() => mint()) : [] }));
const draftOf = (p: PageFull): Draft => ({ title: p.title, slug: p.slug, seo: p.seo ?? '', status: p.status, blocks: edOf(asBlocks(p.blocks)) });
/** What is saved, and what Discard goes back to: the page without the editor's ids. */
const saved = (d: Draft): string => JSON.stringify({ title: d.title, slug: d.slug, seo: d.seo, blocks: d.blocks.map((e) => e.block) });

/** His `pf(l, path, v, ty)`: a labelled field. His text areas are rich fields (RichField). */
function Field({ l, v, onChange, testId, style }: { l: string; v: string; onChange: (v: string) => void; testId?: string; style?: React.CSSProperties }): React.ReactElement {
  const fid = useId();
  return (
    <div style={style ?? { margin: '6px 0' }}>
      <label className={cx('fl')} htmlFor={fid}>{l}</label>
      <input id={fid} type="text" value={v} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
    </div>
  );
}

/** His picture field: the thumbnail, a file to choose, Remove. */
function Picture({ l, v, onChange }: { l: string; v: string; onChange: (v: string) => void }): React.ReactElement {
  const { toast } = useLayer();
  const [busy, setBusy] = useState(false);
  return (
    <div style={{ margin: '6px 0' }}>
      <span className={cx('fl')}>{l}</span>
      <div className={cx('row')}>
        <div className={cx('peim')}>{v !== '' ? <img src={v} alt="" /> : <Icon n="image" s={16} />}</div>
        <input type="file" accept="image/*" style={{ flex: 1 }} disabled={busy} aria-label={l} onChange={(e) => {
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
        <Btn c="g sm" onClick={() => onChange('')}>Remove</Btn>
      </div>
    </div>
  );
}

export function PageEditor({ id }: { id: string }): React.ReactElement {
  const router = useRouter();
  const { toast } = useLayer();
  const [load] = useRead<PageFull>(`/api/admin/cms/pages/${encodeURIComponent(id)}`);
  const [d, setD] = useState<Draft | null>(null);
  const snap = useRef<Draft | null>(null);
  const [addKind, setAddKind] = useState<BlockKind>('hero');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (load.state !== 'ok' || snap.current !== null) return;
    snap.current = draftOf(load.value);
    setD(draftOf(load.value));
  }, [load]);

  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const designed = load.state === 'ok' ? designedPageOf(load.value.slug) : null;
  if (designed !== null && load.state === 'ok') return <DesignedPageNote id={load.value.id} title={load.value.title} designed={designed} />;
  if (d === null) return <Empty>Opening the page…</Empty>;

  const setBlocks = (f: (b: Ed[]) => Ed[]): void => setD((x) => (x === null ? x : { ...x, blocks: f(x.blocks) }));
  const patch = (bid: string, f: (b: Block) => Block): void => setBlocks((bs) => bs.map((e) => (e.id === bid ? { ...e, block: f(e.block) } : e)));
  const move = (bid: string, step: -1 | 1): void => setBlocks((bs) => {
    const i = bs.findIndex((e) => e.id === bid), j = i + step;
    if (i < 0 || j < 0 || j >= bs.length) return bs;
    const out = bs.slice();
    const a = out[i], b = out[j];
    if (a === undefined || b === undefined) return bs;
    out[i] = b; out[j] = a;
    return out;
  });
  const addItem = (bid: string): void => setBlocks((bs) => bs.map((e) => {
    if (e.id !== bid) return e;
    if (e.block.t === 'cards') return { ...e, block: { ...e.block, items: [...e.block.items, newCard()] }, itemIds: [...e.itemIds, mint()] };
    if (e.block.t === 'faq') return { ...e, block: { ...e.block, items: [...e.block.items, newQuestion()] }, itemIds: [...e.itemIds, mint()] };
    return e;
  }));
  const removeItem = (bid: string, iid: string): void => setBlocks((bs) => bs.map((e) => {
    if (e.id !== bid) return e;
    const j = e.itemIds.indexOf(iid);
    if (j < 0) return e;
    const ids = e.itemIds.filter((x) => x !== iid);
    if (e.block.t === 'cards') return { ...e, block: { ...e.block, items: e.block.items.filter((_, k) => k !== j) }, itemIds: ids };
    if (e.block.t === 'faq') return { ...e, block: { ...e.block, items: e.block.items.filter((_, k) => k !== j) }, itemIds: ids };
    return e;
  }));
  const card = (bid: string, j: number, k: keyof CardItem, v: string): void =>
    patch(bid, (b) => (b.t === 'cards' ? { ...b, items: b.items.map((c, x) => (x === j ? { ...c, [k]: v } : c)) } : b));
  const question = (bid: string, j: number, k: keyof FaqItem, v: string): void =>
    patch(bid, (b) => (b.t === 'faq' ? { ...b, items: b.items.map((c, x) => (x === j ? { ...c, [k]: v } : c)) } : b));
  const cardText = (bid: string, iid: string, v: RichValue): void => setBlocks((bs) => bs.map((e) => {
    if (e.id !== bid || e.block.t !== 'cards') return e;
    const j = e.itemIds.indexOf(iid);
    return { ...e, block: { ...e.block, items: e.block.items.map((c, x) => (x === j ? { ...c, text: v.text, textRich: v.rich } : c)) } };
  }));
  const answer = (bid: string, iid: string, v: RichValue): void => setBlocks((bs) => bs.map((e) => {
    if (e.id !== bid || e.block.t !== 'faq') return e;
    const j = e.itemIds.indexOf(iid);
    return { ...e, block: { ...e.block, items: e.block.items.map((c, x) => (x === j ? { ...c, a: v.text, aRich: v.rich } : c)) } };
  }));

  const save = async (status: 'Published' | 'Draft'): Promise<void> => {
    setBusy(true);
    const r = await send(`/api/admin/cms/pages/${encodeURIComponent(id)}`, 'PUT', { title: d.title, slug: d.slug, seo: d.seo, blocks: d.blocks.map((e) => e.block), status });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    const next = { ...d, status };
    snap.current = next;
    setD(next);
    toast(status === 'Published' ? `${d.title} published` : 'Draft saved');
  };
  const discard = (): void => {
    const s = snap.current;
    if (s === null) return;
    setD({ ...s, blocks: edOf(s.blocks.map((e) => e.block)) });
    toast('Changes discarded');
  };
  const changed = snap.current !== null && saved(snap.current) !== saved(d);

  const section = (e: Ed): React.ReactElement => {
    const b = e.block;
    const set = (k: string) => (v: string): void => patch(e.id, (x) => ({ ...x, [k]: v } as Block));
    let fields: React.ReactNode = null;
    if (b.t === 'hero') {
      fields = <>
        <Field l="Heading" v={b.title} onChange={set('title')} testId="pe-hero-title" />
        <RichField key={`${e.id}-sub`} l="Text under heading" text={b.sub} rich={b.subRich} testId="pe-hero-sub"
          onChange={(v) => patch(e.id, (x) => (x.t === 'hero' ? { ...x, sub: v.text, subRich: v.rich } : x))} />
        <Picture l="Image" v={b.img} onChange={set('img')} />
        <Field l="Button label" v={b.btn} onChange={set('btn')} />
        <Field l="Button link" v={b.link} onChange={set('link')} />
      </>;
    } else if (b.t === 'text') {
      fields = <>
        <Field l="Heading" v={b.h} onChange={set('h')} testId="pe-text-h" />
        <RichField key={`${e.id}-body`} l="Text (new line for a new paragraph)" text={b.body} rich={b.bodyRich} testId="pe-text-body"
          onChange={(v) => patch(e.id, (x) => (x.t === 'text' ? { ...x, body: v.text, bodyRich: v.rich } : x))} />
      </>;
    } else if (b.t === 'image') {
      fields = <><Picture l="Image" v={b.img} onChange={set('img')} /><Field l="Caption" v={b.cap} onChange={set('cap')} /></>;
    } else if (b.t === 'cta') {
      fields = <><Field l="Heading" v={b.h} onChange={set('h')} /><Field l="Button label" v={b.btn} onChange={set('btn')} /><Field l="Button link" v={b.link} onChange={set('link')} /></>;
    } else if (b.t !== 'cards' && b.t !== 'faq') {
      // A section his 14 December designer added (0217): kept exactly as it is, and edited there.
      fields = <p className={cx('note')} style={{ margin: '6px 0' }} data-testid="pe-designed">
        This section is edited in the Page designer. It is kept as it is when you save here. <a href={`/admin/pdesign?page=${encodeURIComponent(id)}`}>Open the Page designer</a>
      </p>;
    } else if (b.t === 'cards') {
      fields = <>
        <Field l="Section heading" v={b.h} onChange={set('h')} />
        {b.items.map((c, j) => {
          const iid = e.itemIds[j] ?? `${e.id}-${j}`;
          return (
            <div key={iid} className={cx('peit')} data-testid="pe-card">
              <div className={cx('row')}><b style={{ fontSize: 12 }}>Card {j + 1}</b><span className={cx('sp')} /><Btn c="g sm" onClick={() => removeItem(e.id, iid)}>Remove</Btn></div>
              <Picture l="Image" v={c.img} onChange={(v) => card(e.id, j, 'img', v)} />
              <Field l="Small tag" v={c.tag} onChange={(v) => card(e.id, j, 'tag', v)} />
              <Field l="Title" v={c.title} onChange={(v) => card(e.id, j, 'title', v)} />
              <RichField key={`${iid}-text`} l="Text" text={c.text} rich={c.textRich} testId="pe-card-text" onChange={(v) => cardText(e.id, iid, v)} />
            </div>
          );
        })}
        <Btn c="g sm" style={{ marginTop: 8 }} onClick={() => addItem(e.id)}>+ Add card</Btn>
      </>;
    } else if (b.t === 'faq') {
      fields = <>
        <Field l="Section heading" v={b.h} onChange={set('h')} />
        {b.items.map((c, j) => {
          const iid = e.itemIds[j] ?? `${e.id}-${j}`;
          return (
            <div key={iid} className={cx('peit')} data-testid="pe-question">
              <div className={cx('row')}><b style={{ fontSize: 12 }}>Question {j + 1}</b><span className={cx('sp')} /><Btn c="g sm" onClick={() => removeItem(e.id, iid)}>Remove</Btn></div>
              <Field l="Question" v={c.q} onChange={(v) => question(e.id, j, 'q', v)} />
              <RichField key={`${iid}-a`} l="Answer" text={c.a} rich={c.aRich} testId="pe-question-a" onChange={(v) => answer(e.id, iid, v)} />
            </div>
          );
        })}
        <Btn c="g sm" style={{ marginTop: 8 }} onClick={() => addItem(e.id)}>+ Add question</Btn>
      </>;
    }
    return (
      <div key={e.id} className={cx('peb')} data-testid="pe-block" data-kind={b.t}>
        <div className={cx('peb-h')}>
          <Chip t={BLOCK_NAMES[b.t]} tone="v" /><span className={cx('sp')} />
          <Btn c="g sm" onClick={() => move(e.id, -1)} title="Move up">↑</Btn>
          <Btn c="g sm" onClick={() => move(e.id, 1)} title="Move down">↓</Btn>
          <Btn c="no sm" onClick={() => setBlocks((bs) => bs.filter((x) => x.id !== e.id))}>Delete</Btn>
        </div>
        {fields}
      </div>
    );
  };

  return (
    <div data-testid="cms-page-editor" data-page={id}>
      <div className={cx('row')} style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        <Btn c="g" onClick={() => router.push('/admin/menus')}>← Back to Menus and pages</Btn>
        <b style={{ font: '700 18px var(--cms-fh)', textTransform: 'uppercase', letterSpacing: '.05em' }} data-testid="pe-title">{d.title}</b>
        <span data-testid="pe-status"><Chip t={d.status} /></span>
        <span className={cx('sp')} />
        <Btn c="g" onClick={discard} disabled={busy} testId="pe-discard">Discard changes</Btn>
        <Btn c="vi" onClick={() => void save('Published')} disabled={busy} testId="pe-publish">Save and publish</Btn>
        <Btn c="g" onClick={() => void save('Draft')} disabled={busy} testId="pe-draft">Save as draft</Btn>
      </div>
      <p className={cx('note')}>
        Edits show in the preview as you type. Nothing reaches the site until you save: Save and publish puts this page live at /p{d.slug.startsWith('/') ? '' : '/'}{d.slug}, Save as draft takes it off.
        {changed ? ' You have changes that are not saved.' : ''}
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 16, alignItems: 'start' }}>
        <div className={cx('card')} data-card style={{ maxHeight: 'calc(100vh - 190px)', overflow: 'auto' }}>
          <h3>Content</h3>
          <div className={cx('peb')}>
            <div className={cx('g2')}>
              <Field style={{}} l="Page title" v={d.title} onChange={(v) => setD({ ...d, title: v })} testId="pe-page-title" />
              <Field style={{}} l="Address" v={d.slug} onChange={(v) => setD({ ...d, slug: v })} testId="pe-page-slug" />
              <Field style={{ gridColumn: '1/-1' }} l="Search title (SEO)" v={d.seo} onChange={(v) => setD({ ...d, seo: v })} />
            </div>
          </div>
          {d.blocks.map(section)}
          <div className={cx('row')} style={{ marginTop: 6 }}>
            <select style={{ width: 'auto' }} value={addKind} aria-label="Section to add" onChange={(e) => {
              const k = BLOCK_KINDS.find((x) => x === e.target.value);
              if (k !== undefined) setAddKind(k);
            }} data-testid="pe-add-kind">
              {BLOCK_KINDS.map((k) => <option key={k} value={k}>{BLOCK_NAMES[k]}</option>)}
            </select>
            <Btn c="vi" onClick={() => setBlocks((bs) => [...bs, ...edOf([newBlock(addKind)])])} testId="pe-add">+ Add section</Btn>
          </div>
        </div>
        <div style={{ position: 'sticky', top: 8 }}>
          <h3 className={cx('ch')}>Live preview</h3>
          <div className={cx('pepv')} style={{ maxHeight: 'calc(100vh - 190px)', overflow: 'auto' }} data-testid="pe-preview">
            <CmsBlocks blocks={d.blocks.map((e) => ({ key: e.id, block: e.block, itemKeys: e.itemIds }))} site={false} />
          </div>
        </div>
      </div>
    </div>
  );
}
