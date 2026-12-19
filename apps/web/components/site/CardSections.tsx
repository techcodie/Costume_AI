'use client';

/**
 * SIR'S SECTIONS (Costume CMS, 14 December: Profile cards; 0218), as a card
 * draws them.
 *
 * A page's card hands its bands to <CardBands>, in its own order. With no
 * sections in force (no design, or one that moves, hides, styles and adds
 * nothing) the bands are drawn exactly as the card drew them before: the same
 * elements in the same containers, with nothing added. With sections, each
 * shown band is drawn in the design's order inside one band of its own, which
 * carries its background, roundness and space; the admin's own sections are
 * drawn among them, their text filled with that card's own details. A hidden
 * band is not drawn at all.
 *
 * In the CMS's "Sections" view (`edit`), every band is outlined in its colour
 * with his chip on it (name, move up, move down, hide, and a grip to drag it),
 * a hidden band shows as "Hidden section", and "+ Add a section here" follows
 * each band.
 */
import { createContext, Fragment, useContext, useMemo, useState, type CSSProperties, type DragEvent, type MouseEvent, type ReactNode } from 'react';

import { fillTokens, resolveSections, SEC_COLOURS, type CardPage, type CardSections, type ResolvedSections, type SecBlock } from '../../lib/page-cards';
import { SitePicture } from './SitePicture';

/** What the CMS's Sections view does when a band's chip or a drop asks for it. */
export interface SectionEdit {
  selected: string | null;
  select: (id: string) => void;
  move: (id: string, by: -1 | 1) => void;
  /** Put `id` just before or after `at` (his drag). */
  place: (id: string, at: string, after: boolean) => void;
  toggle: (id: string) => void;
  addAfter: (id: string) => void;
}

interface Ctx { page: CardPage; r: ResolvedSections; edit: SectionEdit | null }
const SectionsContext = createContext<Ctx | null>(null);

export function CardSectionsProvider({ page, sec, edit, children }: { page: CardPage; sec: CardSections | undefined; edit?: SectionEdit; children: ReactNode }): React.ReactElement {
  const r = useMemo(() => resolveSections(page, sec), [page, sec]);
  const value = useMemo(() => ({ page, r, edit: edit ?? null }), [page, r, edit]);
  return <SectionsContext.Provider value={value}>{children}</SectionsContext.Provider>;
}

const DRAG = 'application/x-card-band';

/** One thing inside an admin's own section, his pkBlock. */
function Block({ b, tokens, edit }: { b: SecBlock; tokens: Readonly<Record<string, string>>; edit: boolean }): React.ReactElement | null {
  switch (b.t) {
    case 'text':
      return <div className="pcs-tx" style={{ fontSize: b.sz ?? 13, color: b.col ?? '#666666', fontWeight: b.b === true ? 700 : 500, textAlign: b.al ?? 'left' }}>{fillTokens(b.v, tokens)}</div>;
    case 'tags': {
      const tags = fillTokens(b.v, tokens).split(',').map((x) => x.trim()).filter((x) => x !== '');
      // Display-only spans with no state of their own: nothing here is typed into, so the place is the key.
      return <div className="pcs-tags">{tags.map((x, i) => <span key={i} className="pcs-tag">{x}</span>)}</div>;
    }
    case 'btn': {
      const colour: CSSProperties | undefined = b.col === undefined ? undefined : b.o === true ? { color: b.col } : { background: b.col };
      // No handler of its own: a press is a press on the card, and opens what the card opens.
      return <button type="button" className={`pcs-btn${b.o === true ? ' pcs-o' : ''}`} style={colour}>{fillTokens(b.v, tokens)}</button>;
    }
    case 'img':
      // On the site a picture whose address fails is dropped (SitePicture); the CMS's Sections view draws it as it is.
      // eslint-disable-next-line @next/next/no-img-element -- a picture the CMS stored, by its own path
      if (b.img !== undefined) return edit ? <img className="pcs-img" src={b.img} alt="" style={{ height: b.h ?? 120, borderRadius: b.rad ?? 12 }} />
        : <SitePicture className="pcs-img" src={b.img} alt="" style={{ height: b.h ?? 120, borderRadius: b.rad ?? 12 }} />;
      // The site draws nothing for a picture not chosen yet; only the CMS shows where it will go.
      return edit ? <div className="pcs-imgph" style={{ height: b.h ?? 120 }}>Picture goes here</div> : null;
    case 'hr':
      return <hr className="pcs-hr" />;
    case 'sp':
      return <div style={{ height: b.h ?? 12 }} />;
  }
}

/**
 * A card's bands. `bands` is the card's own list, in its own order; the first
 * `head` of them sit outside the card's body container (`bodyClass`), the rest
 * inside it, exactly as the card always drew them. `tail` follows the bands.
 */
export function CardBands({ page, bands, tokens, head, bodyClass, tail }: {
  /** The page whose card design may section these bands; null for a card no page's design reaches. */
  page: CardPage | null; bands: readonly (readonly [string, ReactNode])[]; tokens: Readonly<Record<string, string>>;
  head?: number; bodyClass?: string; tail?: ReactNode;
}): React.ReactElement {
  const ctx = useContext(SectionsContext);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);

  if (ctx === null || page === null || ctx.page !== page) {
    const lead = head ?? bands.length;
    const draw = (list: readonly (readonly [string, ReactNode])[]): ReactNode[] => list.map(([id, n]) => <Fragment key={id}>{n}</Fragment>);
    return <>{draw(bands.slice(0, lead))}{bodyClass === undefined ? draw(bands.slice(lead)) : <div className={bodyClass}>{draw(bands.slice(lead))}</div>}{tail}</>;
  }

  const { r, edit } = ctx;
  const own = new Map(bands.map(([id, n]) => [id, n] as const));
  const shown = edit === null ? r.ids.filter((id) => !r.hidden(id)) : r.ids;
  const items = shown.map((id) => {
    const custom = r.custom(id);
    // An admin's section with nothing the site can draw (no things, or only a picture not chosen yet) counts as empty.
    const node = custom !== null
      ? (custom.blocks.length === 0 || (edit === null && custom.blocks.every((b) => b.t === 'img' && b.img === undefined)) ? null
        : custom.blocks.map((b, i) => <Block key={i} b={b} tokens={tokens} edit={edit !== null} />))
      : own.get(id);
    // A band this card has nothing in (a gig with no details) is not drawn on the site; the CMS shows it, empty.
    if (node === undefined || (node === null && edit === null)) return null;
    const st = r.style(id);
    const style: CSSProperties & Record<'--sc', string> = {
      '--sc': SEC_COLOURS[r.ids.indexOf(id) % SEC_COLOURS.length] ?? SEC_COLOURS[0],
      ...(st.bg === undefined || st.bg === null ? {} : { background: st.bg }),
      ...(st.rad === undefined ? {} : { borderRadius: st.rad }),
      ...(st.pt === undefined ? {} : { paddingTop: st.pt }),
      ...(st.pb === undefined ? {} : { paddingBottom: st.pb }),
    };
    const common = { 'data-band': id, 'data-edge': r.edge(id) ? '' : undefined, 'data-own': custom !== null ? '' : undefined, style };
    if (edit === null) return <div key={id} className="pcs" {...common}>{node}</div>;

    const label = r.label(id);
    const hidden = r.hidden(id);
    const stop = (e: MouseEvent): void => { e.stopPropagation(); e.preventDefault(); };
    // Below the band's middle is after it, above is before: read from the pointer at each event, never remembered.
    const half = (e: DragEvent<HTMLDivElement>): boolean => { const box = e.currentTarget.getBoundingClientRect(); return e.clientY > box.top + box.height / 2; };
    const over = (e: DragEvent<HTMLDivElement>): void => {
      if (!e.dataTransfer.types.includes(DRAG)) return;
      e.preventDefault();
      const after = half(e);
      if (drop?.id !== id || drop.after !== after) setDrop({ id, after });
    };
    const cls = ['pcs', 'pcs-x', edit.selected === id ? 'pcs-sel' : '', drop?.id === id ? (drop.after ? 'pcs-da' : 'pcs-db') : ''].filter((c) => c !== '').join(' ');
    return (
      <div key={id} className={cls} {...common} data-hidden={hidden ? '' : undefined}
        onClick={(e) => { stop(e); edit.select(id); }}
        onDragOver={over} onDragLeave={() => setDrop(null)}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const moved = e.dataTransfer.getData(DRAG); setDrop(null); if (moved !== '' && moved !== id) edit.place(moved, id, half(e)); }}>
        <span className="pcs-chip" onClick={stop} data-testid="pcs-chip">
          <i draggable title="Drag to move this section" aria-hidden="true" data-testid="pcs-grip"
            onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData(DRAG, id); e.dataTransfer.effectAllowed = 'move'; }}>⋮⋮</i>
          <button type="button" onClick={(e) => { stop(e); edit.select(id); }}>{label}</button>
          <button type="button" title="Move up" aria-label={`Move ${label} up`} onClick={(e) => { stop(e); edit.move(id, -1); }}>▲</button>
          <button type="button" title="Move down" aria-label={`Move ${label} down`} onClick={(e) => { stop(e); edit.move(id, 1); }}>▼</button>
          <button type="button" title={`${hidden ? 'Show' : 'Hide'} this section`} onClick={(e) => { stop(e); edit.toggle(id); }}>{hidden ? 'Show' : 'Hide'}</button>
        </span>
        {hidden ? <div className="pcs-hidn">Hidden section</div> : node ?? <div className="pcs-hidn">{custom !== null ? 'Empty section' : 'Nothing here on this card'}</div>}
        <span className="pcs-addw"><button type="button" onClick={(e) => { stop(e); edit.addAfter(id); }} data-testid="pcs-add-here">+ Add a section here</button></span>
      </div>
    );
  });
  return <>{bodyClass === undefined ? items : <div className={bodyClass}>{items}</div>}{tail}</>;
}
