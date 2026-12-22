'use client';

/**
 * SIR'S PER-PART EDITING (Costume CMS, 14 December: Profile cards, "Click any
 * part of the card"; 0219), as a card draws it.
 *
 * Every part of a page's card carries its key (`data-part`). A part's look
 * and its switch are CSS (lib/page-cards.ts `partsCss`, drawn by PageCards).
 * What changes a part's CONTENT is read here: its words for every card, one
 * card's own words (by the id of the record the card draws), and its icon.
 * Outside a design, or for a part the design says nothing about, each gives
 * back exactly what the card passed in, so the card draws as it always has.
 *
 * In the CMS (`edit`) a click on any part chooses it, whatever the part's own
 * click would have done, and a double-click chooses it and puts the cursor in
 * its words.
 */
import { createContext, useContext, useMemo, type MouseEvent, type ReactNode } from 'react';

import { CARD_ICON_PATHS, type CardIconName } from '../../lib/card-icons';
import { partOf, type CardPage, type PageCardDesign } from '../../lib/page-cards';
import { GONE_LINE } from '../../lib/site-picture';
import { SitePicture } from './SitePicture';

/** What the CMS does when a part is clicked (`type`: double-clicked, to type its words). */
export interface PartEdit { selected: string | null; select: (key: string, type: boolean) => void }

interface Ctx { page: CardPage; d: PageCardDesign; edit: PartEdit | null }
const PartsContext = createContext<Ctx | null>(null);

export function CardPartsProvider({ page, design, edit, children }: { page: CardPage; design: PageCardDesign; edit?: PartEdit; children: ReactNode }): React.ReactElement {
  const value = useMemo(() => ({ page, d: design, edit: edit ?? null }), [page, design, edit]);
  if (edit === undefined) return <PartsContext.Provider value={value}>{children}</PartsContext.Provider>;
  // The innermost part under the pointer is the one chosen, as his `closest('[data-el]')`.
  const choose = (e: MouseEvent<HTMLDivElement>, type: boolean): void => {
    const t = e.target instanceof Element ? e.target.closest('[data-part]') : null;
    const k = t === null || !e.currentTarget.contains(t) ? null : t.getAttribute('data-part');
    if (k === null || partOf(page, k) === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    edit.select(k, type);
  };
  return (
    <PartsContext.Provider value={value}>
      <div className="pcp" onClickCapture={(e) => choose(e, false)} onDoubleClickCapture={(e) => choose(e, true)}>{children}</div>
    </PartsContext.Provider>
  );
}

/** One of his 32 icons, at a size. */
export function CardIcon({ n, s }: { n: CardIconName; s: number }): React.ReactElement {
  if (n === 'T') return <b className="pcp-t" style={{ fontSize: s }} data-icon="T" aria-hidden="true">T</b>;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-icon={n}>
      {/* Fixed path data, never reordered: the place is the key. */}
      {CARD_ICON_PATHS[n].split(/(?=M)/).map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

export interface CardPartTools {
  /** An `l` part's words: the design's for every card, else the card's own. */
  label: (k: string, def: string) => string;
  /** An `f` part's words: this card's own from the design, else the record's. */
  words: (k: string, def: string) => string;
  /** A part's icon: his library icon or a stored picture, else the card's own. */
  icon: (k: string, def: ReactNode) => ReactNode;
}

/** The design's words and icons for one card of `page`, the card drawing the record `id`. */
export function useCardParts(page: CardPage | null, id: string | null = null): CardPartTools {
  const ctx = useContext(PartsContext);
  const d = ctx !== null && page !== null && ctx.page === page ? ctx.d : null;
  return {
    label: (k, def) => d?.tx?.[k] ?? def,
    words: (k, def) => (id === null ? def : d?.card?.[id]?.[k] ?? def),
    icon: (k, def) => {
      const i = d?.ico?.[k];
      const size = page === null ? undefined : partOf(page, k)?.icon;
      if (i === undefined || size === undefined) return def;
      const z = i.sz ?? size;
      const look = { className: i.cover === true ? 'pcp-ui pcp-cov' : 'pcp-ui', style: i.cover === true ? undefined : { width: z, height: z } };
      // On the site a picture whose address fails is dropped (SitePicture); the CMS's part editing marks its place.
      if (i.img !== undefined) {
        const gone = ctx !== null && ctx.edit !== null
          ? <span className={`${look.className} pcp-gone`} style={look.style} role="img" aria-label={GONE_LINE} title={GONE_LINE} data-icon="gone" data-testid="cms-picture-gone" />
          : undefined;
        return <SitePicture {...look} src={i.img} alt="" data-icon="picture" whenGone={gone} />;
      }
      return i.lib === undefined ? def : <CardIcon n={i.lib} s={z} />;
    },
  };
}

/** A part's words, for a card drawn on the server (the CMS card): `l` parts read the words for every card, the rest this card's own. */
export function PartText({ page, k, id, def }: { page: CardPage | null; k: string; id?: string; def: string }): React.ReactElement {
  const t = useCardParts(page, id ?? null);
  return <>{page !== null && partOf(page, k)?.kind === 'l' ? t.label(k, def) : t.words(k, def)}</>;
}

/** A part's icon, for a card drawn on the server; `def` is what the card draws with no icon chosen (nothing, for a part with none of its own). */
export function PartIcon({ page, k, def }: { page: CardPage | null; k: string; def?: ReactNode }): React.ReactElement {
  const t = useCardParts(page);
  return <>{t.icon(k, def ?? null)}</>;
}
