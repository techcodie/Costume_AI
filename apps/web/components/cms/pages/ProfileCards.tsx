'use client';

/**
 * SIR'S PROFILE CARDS (Costume CMS, 14 December: Site → Profile cards, "the
 * real card for each page, with live design tools"; 0216).
 *
 * A tab for each page with cards (Shop, Movie merchandise, Design Studio,
 * Marketplace, Freelance gigs); the card shown here, chosen from the page's
 * real records and drawn by the page's own card component; his design tools
 * (Colours and shape, Layout and image, Show or hide parts, Save design,
 * Reset design); and every card of the page below, in the design as it is
 * being changed. Saved, the design is what the page draws for every visitor
 * (components/site/PageCards.tsx).
 *
 * His Sections (0218; CardSectionTools.tsx): "Without sections | Sections"
 * above the card; in Sections, every band of the real card outlined with his
 * chip (move, hide, drag) and "+ Add a section here"; the Sections list; one
 * band's panel; and his "Add a section". Saved with the design, the bands are
 * what the page draws (components/site/CardSections.tsx).
 *
 * His per-part editing (0219; CardPartTools.tsx): "Click any part of the
 * card", on the stage or in the list of parts; the part's panel (its words for
 * every card or for this card only, or where they are changed instead; its
 * look; its icon; Show this part; Reset this part); and his rating's place and
 * look, with the sentence saying why no card draws a rating. Saved with the
 * design, the parts are what the page draws (components/site/CardParts.tsx).
 *
 * Not built: his Customise options tiles, which no real card here has.
 */
import { useMemo, useState } from 'react';

import { send, useRead } from '../api';
import { Btn, Chip, Note, Sw, Tabs } from '../bits';
import { cx, fmt } from '../format';
import { ConfirmBox, useLayer } from '../layer';
import { ProductCard, type ShopProduct } from '../../commerce/ShopStudio';
import { MarketCard, type MarketItem } from '../../commerce/MarketplaceStudio';
import { JobCard, type Gig } from '../../people/GigsStudio';
import { MerchCatalogue } from '../../our-content/MerchCatalogue';
import { DesignLibrary } from '../../our-content/DesignLibrary';
import type { PublicDesign, PublicMerch } from '../content';
import { PageCards } from '../../site/PageCards';
import type { SectionEdit } from '../../site/CardSections';
import type { PartEdit } from '../../site/CardParts';
import { AddSection, SectionList, SectionPanel } from './CardSectionTools';
import { PartPanel, PartPicker } from './CardPartTools';
import {
  addSection, asDesign, CARD_FONTS, CARD_PAGES, CARD_SIZES, deleteSection, editBlocks, moveBand, PAGE_LOOK, partRows, placeBand, renameBand, resetBand,
  resolveSections, styleBand, toggleBand, type CardPage, type CardSections, type PageCardDesign, type SecBlockKind,
} from '../../../lib/page-cards';

export interface CardRecords {
  shop: ShopProduct[] | null; merch: PublicMerch[] | null; ds: PublicDesign[] | null; market: MarketItem[] | null; fl: Gig[] | null;
}

const noop = (): void => {};
const NOW = Date.now();

/** One page's records, as a uniform list of ids and names for the pickers and the search. */
function named(r: CardRecords, k: CardPage): { id: string; name: string }[] {
  if (k === 'shop') return (r.shop ?? []).map((p) => ({ id: p.id, name: p.name }));
  if (k === 'merch') return (r.merch ?? []).map((p) => ({ id: p.id, name: p.name }));
  if (k === 'ds') return (r.ds ?? []).map((p) => ({ id: p.id, name: p.title }));
  if (k === 'market') return (r.market ?? []).map((p) => ({ id: p.key, name: p.title }));
  return (r.fl ?? []).map((g) => ({ id: g.id, name: g.title }));
}

/** A record's own words for one of its card's `f` parts: what the card shows when nothing is typed for it. */
function ownWords(r: CardRecords, k: CardPage, id: string, part: string): string {
  if (k === 'fl' && part === 'desc') return (r.fl ?? []).find((g) => g.id === id)?.note ?? '';
  return part === 'title' ? named(r, k).find((x) => x.id === id)?.name ?? '' : '';
}

/** The page's own card component, for the records whose ids are given, inside that page's own grid. */
function Cards({ r, k, ids, one }: { r: CardRecords; k: CardPage; ids: ReadonlySet<string>; one?: boolean }): React.ReactElement {
  const solo = one === true ? { gridTemplateColumns: 'minmax(0,1fr)' } : undefined;
  if (k === 'shop') {
    return <div className="sv-sc-grid" style={solo}>{(r.shop ?? []).filter((p) => ids.has(p.id)).map((p) => <ProductCard key={p.id} p={p} now={NOW} onOpen={noop} onSave={noop} onShare={noop} />)}</div>;
  }
  if (k === 'market') {
    return <div className="sv-mkp"><div className="sv-mk-grid" style={{ padding: 0, ...solo }}>{(r.market ?? []).filter((p) => ids.has(p.key)).map((p) => <MarketCard key={p.key} item={p} onOpen={noop} onSave={noop} onShare={noop} />)}</div></div>;
  }
  if (k === 'fl') {
    return <div className="sv-ld-gr" style={solo}>{(r.fl ?? []).filter((g) => ids.has(g.id)).map((g, i) => <JobCard key={g.id} g={g} saved={false} now={NOW} index={i} onSlide={noop} onSave={noop} onPortfolio={noop} onAct={noop} onMine={noop} />)}</div>;
  }
  if (k === 'merch') return <MerchCatalogue products={(r.merch ?? []).filter((p) => ids.has(p.id))} />;
  return <DesignLibrary designs={(r.ds ?? []).filter((d) => ids.has(d.id))} />;
}

export function ProfileCards({ records }: { records: CardRecords }): React.ReactElement {
  const { open, toast } = useLayer();
  const [saved, reload] = useRead<{ designs: Record<string, { design: unknown }> }>('/api/admin/cms/page-cards');
  const [k, setK] = useState<CardPage>('shop');
  const [edits, setEdits] = useState<Partial<Record<CardPage, PageCardDesign>>>({});
  const [pick, setPick] = useState<Partial<Record<CardPage, string>>>({});
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [secMode, setSecMode] = useState<Partial<Record<CardPage, boolean>>>({});
  const [secSel, setSecSel] = useState<Partial<Record<CardPage, string | null>>>({});
  const [partSel, setPartSel] = useState<Partial<Record<CardPage, { k: string; type: boolean } | null>>>({});

  const stored = (p: CardPage): PageCardDesign => (saved.state === 'ok' ? asDesign(p, saved.value.designs[p]?.design) ?? {} : {});
  const d: PageCardDesign = edits[k] ?? stored(k);
  const set = (o: Partial<PageCardDesign>): void => setEdits({ ...edits, [k]: { ...d, ...o } });
  const look = PAGE_LOOK[k];
  const page = CARD_PAGES.find((p) => p.k === k) ?? CARD_PAGES[0];
  const list = named(records, k);
  const shownId = pick[k] ?? list[0]?.id ?? null;
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    return new Set(list.filter((x) => t === '' || x.name.toLowerCase().includes(t)).slice(0, 30).map((x) => x.id));
  }, [list, q]);
  const hidden = new Set(d.hide ?? []);
  const changed = edits[k] !== undefined;

  // His Sections. A band is named by its id; the panel shows the band chosen on the card or in the list.
  const sec: CardSections = d.sec ?? {};
  const setSec = (next: CardSections): void => set({ sec: next });
  const bandIds = resolveSections(k, d.sec).ids;
  const selected = secSel[k] ?? null;
  const shownSel = selected !== null && bandIds.includes(selected) ? selected : null;
  // A band and a part are never both chosen: choosing one lets the other go, as his file does.
  const select = (id: string | null): void => { setSecSel({ ...secSel, [k]: id }); if (id !== null) setPartSel({ ...partSel, [k]: null }); };
  const part = partSel[k] ?? null;
  const pickPart = (key: string | null, type = false): void => {
    setPartSel({ ...partSel, [k]: key === null ? null : { k: key, type } });
    if (key !== null) setSecSel({ ...secSel, [k]: null });
  };
  const parts: PartEdit = { selected: part?.k ?? null, select: (key, type) => pickPart(key, type) };
  const sectionsOn = secMode[k] === true;
  const openAdd = (after: string): void => {
    open(<AddSection page={k} sec={d.sec} after={after} onAdd={(name: string, at: string, first: SecBlockKind) => {
      const made = addSection(k, sec, name, at, first);
      setEdits({ ...edits, [k]: { ...d, sec: made.sec } });
      setSecSel({ ...secSel, [k]: made.id });
      setSecMode({ ...secMode, [k]: true });
      toast('Section added');
    }} />);
  };
  const edit: SectionEdit | undefined = sectionsOn ? {
    selected: shownSel,
    select: (id) => select(id),
    move: (id, by) => setSec(moveBand(k, sec, id, by)),
    place: (id, at, after) => setSec(placeBand(k, sec, id, at, after)),
    toggle: (id) => setSec(toggleBand(sec, id)),
    addAfter: openAdd,
  } : undefined;

  const choosePart = part === null ? (
    <div className={cx('pk2-s w')}><PartPicker page={k} d={d} onPick={(key) => pickPart(key)} /></div>
  ) : (
    <div className={cx('pk2-s w')}>
      <PartPanel key={`${k}:${part.k}:${shownId ?? ''}`} page={k} d={d} k={part.k} id={shownId} own={shownId === null ? '' : ownWords(records, k, shownId, part.k)} type={part.type}
        onChange={(next) => setEdits({ ...edits, [k]: next })} onDone={() => pickPart(null)} />
    </div>
  );

  const save = async (): Promise<void> => {
    setBusy(true);
    const r = await send(`/api/admin/cms/page-cards/${k}`, 'PUT', { design: d });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    const rest = { ...edits };
    delete rest[k];
    setEdits(rest);
    reload();
    toast(`Saved. Every ${page?.page ?? ''} card now looks like this.`);
  };
  const reset = (): void => {
    open(<ConfirmBox msg={`Reset the design? Every ${page?.page ?? ''} card goes back to the page's own look.`} label="Reset design" onYes={async () => {
      const r = await send(`/api/admin/cms/page-cards/${k}`, 'DELETE');
      if (r.error !== null) return r.error;
      const rest = { ...edits };
      delete rest[k];
      setEdits(rest);
      reload();
      toast('Design reset');
      return null;
    }} />);
  };
  const colour = (l: string, key: 'accent' | 'bg' | 'btn' | 'btx' | 'tc'): React.ReactElement => (
    <div><label className={cx('fl')} htmlFor={`pk_${key}`}>{l}</label>
      <input id={`pk_${key}`} type="color" value={d[key] ?? look[key]} onChange={(e) => set({ [key]: e.target.value })} data-testid={`pk-${key}`} style={{ height: 34, padding: 3, width: '100%' }} /></div>
  );

  return (
    <div className={cx('card')} data-card data-testid="pk">
      <Tabs cur={k} onPick={(x) => { setK(x as CardPage); setQ(''); }} tabs={CARD_PAGES.map((p) => ({ k: p.k, l: p.l, n: fmt(named(records, p.k).length) }))} />
      {saved.state === 'refused' ? <Note>{saved.error}</Note> : null}
      <div className={cx('pk2')}>
        <div className={cx('pk2-st')}>
          <label className={cx('fl')} htmlFor="pksel">Card shown here</label>
          {list.length === 0 ? <p className={cx('sub')} data-testid="pk-empty">{records[k] === null ? `The ${page?.page ?? ''} page could not be read, so there is no card to show.` : `The ${page?.page ?? ''} page has no cards yet, so there is none to show here.`}</p> : (
            <select id="pksel" value={shownId ?? ''} onChange={(e) => { setPick({ ...pick, [k]: e.target.value }); pickPart(null); }} data-testid="pk-pick">
              {list.slice(0, 30).map((x) => <option key={x.id} value={x.id}>{x.name.slice(0, 60)}</option>)}
            </select>
          )}
          <div className={cx('pk2-mode')}>
            <div className={cx('seg')} data-testid="pk-mode">
              <button type="button" className={sectionsOn ? undefined : cx('on')} aria-pressed={!sectionsOn} onClick={() => setSecMode({ ...secMode, [k]: false })}>Without sections</button>
              <button type="button" className={sectionsOn ? cx('on') : undefined} aria-pressed={sectionsOn} onClick={() => setSecMode({ ...secMode, [k]: true })} data-testid="pk-mode-sections">Sections</button>
            </div>
          </div>
          <div className={cx('pk2-back')} data-testid="pk-stage">
            <div style={{ maxWidth: d.w ?? 290 }}>
              {shownId === null ? null : <PageCards page={k} design={d} edit={edit} parts={parts}><Cards r={records} k={k} ids={new Set([shownId])} one /></PageCards>}
            </div>
          </div>
          <p className={cx('sub')} style={{ margin: '8px 2px 0' }}>
            {sectionsOn ? 'Each coloured band is a section. Click a band to change it, use the ▲ ▼ buttons or drag ⋮⋮ to move it, and use + to add a new one. ' : ''}
            This is the card as users see it on the {page?.page} page. Words typed for this card only change this card; colours, shape, fonts, icons, sections and the parts shown change all {fmt(list.length)} cards.
          </p>
        </div>
        <aside className={cx('pk2-tools')} data-testid="pk-tools">
          <div className={cx('pk2-s w')}>
            <div className={cx('row')}><b style={{ font: '700 15px var(--cms-fh)', letterSpacing: '.06em', textTransform: 'uppercase' }}>Design tools</b><span className={cx('sp')} /><Chip t={`All ${page?.l ?? ''} cards`} tone="v" /></div>
          </div>
          {shownSel === null ? choosePart : (
            <div className={cx('pk2-s w')}>
              <SectionPanel key={`${k}:${shownSel}`} page={k} sec={d.sec} id={shownSel}
                onDone={() => select(null)}
                onRename={(name) => setSec(renameBand(k, sec, shownSel, name))}
                onStyle={(patch) => setSec(styleBand(sec, shownSel, patch))}
                onToggle={() => setSec(toggleBand(sec, shownSel))}
                onMove={(by) => setSec(moveBand(k, sec, shownSel, by))}
                onBlocks={(blocks) => setSec(editBlocks(sec, shownSel, () => blocks))}
                onDelete={() => { setSec(deleteSection(sec, shownSel)); select(null); toast('Section deleted'); }}
                onReset={() => setSec(resetBand(sec, shownSel))} />
            </div>
          )}
          <div className={cx('pk2-s w')}>
            <SectionList page={k} sec={d.sec} selected={shownSel} onSelect={(id) => select(id)} onMove={(id, by) => setSec(moveBand(k, sec, id, by))}
              onToggle={(id) => setSec(toggleBand(sec, id))} onAdd={openAdd} />
          </div>
          <div className={cx('pk2-s')}><h4>Colours and shape</h4>
            <div className={cx('g2')}>
              {colour('Accent', 'accent')}{colour('Card background', 'bg')}{colour('Button', 'btn')}{colour('Button text', 'btx')}{colour('Title colour', 'tc')}
              <div><label className={cx('fl')} htmlFor="pk_rad">Corner roundness</label><input id="pk_rad" type="range" min={0} max={40} value={d.rad ?? look.rad} onChange={(e) => set({ rad: Number(e.target.value) })} /></div>
              <div><label className={cx('fl')} htmlFor="pk_ts">Title size</label><input id="pk_ts" type="range" min={12} max={34} value={d.ts ?? look.ts} onChange={(e) => set({ ts: Number(e.target.value) })} /></div>
              <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="pk_tf">Title font</label>
                <select id="pk_tf" value={d.tf ?? ''} onChange={(e) => { const v = e.target.value; const next = { ...d }; if (v === '') delete next.tf; else next.tf = v; setEdits({ ...edits, [k]: next }); }} data-testid="pk-tf">
                  <option value="">The page&apos;s own</option>
                  {Object.keys(CARD_FONTS).map((f) => <option key={f} value={f} style={{ fontFamily: CARD_FONTS[f] }}>{f}</option>)}
                </select></div>
            </div>
          </div>
          <div className={cx('pk2-s')}><h4>Layout and image</h4>
            <label className={cx('fl')}>Card size</label>
            <div className={cx('seg')}>{CARD_SIZES.map(([w, l]) => <button key={w} type="button" className={d.w === w ? cx('on') : undefined} onClick={() => set({ w })}>{l}</button>)}</div>
            <label className={cx('fl')} style={{ marginTop: 8 }}>Photo fit</label>
            <div className={cx('seg')}>{([['contain', 'Show whole photo'], ['cover', 'Fill the area']] as const).map(([f, l]) => <button key={f} type="button" className={d.fit === f ? cx('on') : undefined} onClick={() => set({ fit: f })}>{l}</button>)}</div>
          </div>
          <div className={cx('pk2-s w')}><h4>Show or hide parts</h4>
            <div className={cx('g2')}>
              {partRows(k).map(([key, l]) => (
                <div key={key} className={cx('row')} style={{ gap: 8, fontSize: 12.5, fontWeight: 600 }} data-testid={`pk-part-${key}`}>
                  <Sw on={!hidden.has(key)} label={l} onChange={(on) => set({ hide: on ? [...hidden].filter((x) => x !== key) : [...hidden, key] })} />{l}
                </div>
              ))}
            </div>
          </div>
          <div className={cx('pk2-s w')}>
            <div className={cx('row')} style={{ flexWrap: 'wrap', gap: 6 }}>
              <Btn c="vi sm" onClick={() => void save()} disabled={busy || !changed} testId="pk-save">Save design</Btn>
              <Btn c="g sm" onClick={reset} testId="pk-reset">Reset design</Btn>
              <span className={cx('sp')} />
              <a className={cx('btn g sm')} href={page?.href ?? '/'} target="_blank" rel="noreferrer">Open the {page?.page} page</a>
            </div>
            {changed ? <p className={cx('sub')} style={{ margin: '6px 0 0' }} data-testid="pk-unsaved">Not saved yet. The page shows these changes after Save design.</p> : null}
          </div>
        </aside>
      </div>
      <div className={cx('row')} style={{ marginTop: 18 }}>
        <h4 style={{ margin: 0, font: '700 13px var(--cms-fh)', letterSpacing: '.06em', textTransform: 'uppercase' }}>All {page?.l} cards</h4>
        <span className={cx('sp')} />
        <input type="text" placeholder="Search cards" aria-label="Search cards" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} data-testid="pk-search" />
      </div>
      <div className={cx('pk2-grid')} data-testid="pk-grid">
        {matches.size === 0 ? <p className={cx('sub')}>{list.length === 0 ? 'No cards on this page yet.' : 'Nothing matches.'}</p>
          : <PageCards page={k} design={d}><Cards r={records} k={k} ids={matches} /></PageCards>}
      </div>
      {list.length > 30 ? <p className={cx('sub')}>Showing the first 30 of {fmt(list.length)}; search to find the others.</p> : null}
    </div>
  );
}
