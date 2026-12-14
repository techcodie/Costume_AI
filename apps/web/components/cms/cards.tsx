/**
 * SIR'S CARDS, AS USERS SEE THEM — his `KD`, `cdef` and `cardHTML`
 * (design/uploads/costume-cms-7dec.html), typed.
 *
 * `KD` says, for each of his seven kinds (Marketplace listing, Design,
 * Merchandise, Component, Shop product, Freelancer card, Workshop card), which
 * field is the title and how the subtitle, price, badge and meta line are
 * read from the record; `cdef` is a card's style before anybody edits it;
 * `ContentCard` draws one card. The same component draws the admin's live
 * preview and the card a user sees, so what the editor shows is what the
 * site shows.
 *
 * One addition to his card: where the card has no picture of its own but the
 * item does (a design's image, a product's mockup), the item's is shown rather
 * than the icon — a user should see the design they are being offered.
 */
import { Fragment, type CSSProperties, type ReactNode } from 'react';

import type { CardStyle } from './content';
import { DSC, ERAS, GR, GROUPS, MT, SC, TEMPLATES } from './content';
import { cx, inr } from './format';
import { Icon } from './icons';
import { CardBands } from '../site/CardSections';
import { PartIcon, PartText } from '../site/CardParts';

export type CardKind = 'market' | 'ds' | 'merch' | 'comp' | 'shop' | 'fl' | 'ws';
export type Rec = Record<string, unknown>;

export interface KindField { k: string; l: string; t?: 'text' | 'number' | 'select'; o?: readonly string[]; half?: boolean; readOnly?: boolean }
export interface KindDef {
  /** The field that is the card's title. */
  t: string;
  sub: (o: Rec) => string; price: (o: Rec) => string; badge: (o: Rec) => string; meta: (o: Rec) => string;
  icon: string; nm: string; fields: KindField[];
}

const s = (o: Rec, k: string): string => {
  const v = o[k];
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
};
const num = (o: Rec, k: string): number => (typeof o[k] === 'number' ? (o[k] as number) : Number(o[k] ?? 0) || 0);

/** His KD. Lists that are another page's own data (cities, brands) are passed to the editor by that page. */
export const KD: Record<CardKind, KindDef> = {
  market: {
    t: 'item', sub: (o) => s(o, 'seller'), price: (o) => `${inr(num(o, 'price'))} ${s(o, 'unit')}`.trim(), badge: (o) => s(o, 'type'),
    meta: (o) => `${s(o, 'city')} · ${s(o, 'views')} views`, icon: 'box', nm: 'Marketplace listing',
    fields: [{ k: 'item', l: 'Title' }, { k: 'seller', l: 'Seller', half: true }, { k: 'type', l: 'Rent or sell', t: 'select', o: ['Rent', 'Sell'], half: true },
      { k: 'price', l: 'Price in rupees', t: 'number', half: true }, { k: 'city', l: 'City', t: 'select', half: true },
      { k: 'status', l: 'Status', t: 'select', o: ['Live', 'Pending', 'Rejected', 'Sold'], half: true }],
  },
  ds: {
    t: 'title', sub: (o) => s(o, 'cat'), price: (o) => (num(o, 'price') > 0 ? inr(num(o, 'price')) : 'Free'), badge: (o) => s(o, 'status'),
    meta: (o) => `${num(o, 'dl')} downloads`, icon: 'pen', nm: 'Design',
    fields: [{ k: 'title', l: 'Title' }, { k: 'cat', l: 'Category', t: 'select', o: DSC, half: true },
      { k: 'price', l: 'Price in rupees (0 for free)', t: 'number', half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Published', 'Draft', 'In review'], half: true },
      // The admin who uploaded it: a fact about the upload, so it is shown and not typed.
      { k: 'author', l: 'Author', half: true, readOnly: true }],
  },
  merch: {
    t: 'name', sub: (o) => s(o, 'type'), price: (o) => inr(num(o, 'price')), badge: (o) => s(o, 'status'), meta: (o) => `MOQ ${num(o, 'moq')}`, icon: 'shop', nm: 'Merchandise',
    fields: [{ k: 'name', l: 'Name' }, { k: 'type', l: 'Product type', t: 'select', o: MT, half: true }, { k: 'price', l: 'Price (₹2,000 or more)', t: 'number', half: true },
      { k: 'moq', l: 'Minimum order', t: 'number', half: true }, { k: 'stock', l: 'Stock', t: 'number', half: true },
      { k: 'tpl', l: 'Canvas template', t: 'select', o: TEMPLATES, half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Live', 'Draft', 'Hidden'], half: true }],
  },
  comp: {
    t: 'name', sub: (o) => `${s(o, 'cat')} · ${s(o, 'era')}`, price: (o) => s(o, 'region'), badge: (o) => s(o, 'status'), meta: (o) => `${num(o, 'saves')} saves`,
    icon: 'layers', nm: 'Component',
    fields: [{ k: 'name', l: 'Name' }, { k: 'cat', l: 'Group', t: 'select', o: GROUPS, half: true }, { k: 'era', l: 'Era', t: 'select', o: ERAS, half: true },
      { k: 'region', l: 'Region', half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Published', 'Draft'], half: true }],
  },
  shop: {
    t: 'name', sub: (o) => s(o, 'brand'), price: (o) => inr(num(o, 'price')), badge: (o) => s(o, 'made'), meta: (o) => `${s(o, 'rating')} ★ · ${num(o, 'sold')} sold`,
    icon: 'cart', nm: 'Shop product',
    fields: [{ k: 'name', l: 'Name' }, { k: 'brand', l: 'Brand', t: 'select', half: true }, { k: 'cat', l: 'Category', t: 'select', o: SC, half: true },
      { k: 'price', l: 'Price in rupees', t: 'number', half: true }, { k: 'stock', l: 'Stock', t: 'number', half: true },
      { k: 'made', l: 'Fulfilment', t: 'select', o: ['Made to measure', 'Ready to ship'], half: true },
      { k: 'status', l: 'Status', t: 'select', o: ['Live', 'Pending', 'Hidden', 'Rejected'], half: true }],
  },
  fl: {
    t: 'name', sub: (o) => `${s(o, 'role')} · ${s(o, 'city')}`, price: (o) => `${inr(num(o, 'rate'))} / day`, badge: (o) => s(o, 'verified'),
    meta: (o) => `${s(o, 'rating')} ★ · ${num(o, 'done')} jobs`, icon: 'users', nm: 'Freelancer profile card',
    fields: [{ k: 'name', l: 'Name' }, { k: 'role', l: 'Role', t: 'select', o: GR, half: true }, { k: 'city', l: 'City', t: 'select', half: true },
      { k: 'rate', l: 'Rate per day', t: 'number', half: true }, { k: 'exp', l: 'Years of experience', t: 'number', half: true },
      { k: 'avail', l: 'Availability', t: 'select', o: ['Now', 'In 3 days', 'Next week', 'In 2 weeks', 'Booked'], half: true },
      { k: 'status', l: 'Status', t: 'select', o: ['Live', 'Under review', 'Hidden'], half: true }],
  },
  ws: {
    t: 'name', sub: (o) => s(o, 'skill'), price: (o) => `${num(o, 'capacity')} pieces / month`, badge: (o) => s(o, 'status'),
    meta: (o) => `${s(o, 'city')} · ${s(o, 'rating')} ★`, icon: 'scissors', nm: 'Workshop profile card',
    fields: [{ k: 'name', l: 'Workshop name' }, { k: 'city', l: 'City', t: 'select', half: true }, { k: 'skill', l: 'Specialism', half: true },
      { k: 'capacity', l: 'Pieces per month', t: 'number', half: true }, { k: 'status', l: 'Status', t: 'select', o: ['Verified', 'Pending', 'Suspended'], half: true }],
  },
};

/** His ICONS: the glyphs a card may carry when it has no picture. */
export const CARD_ICONS = ['image', 'box', 'cart', 'pen', 'scissors', 'layers', 'shop', 'users', 'target', 'heart', 'star', 'flag', 'coin', 'film', 'building', 'briefcase'] as const;

export type FullStyle = Required<CardStyle>;

/** His `cdef(k)`. */
export function cdef(k: CardKind): FullStyle {
  return { sub: '', desc: '', tag: '', badge: '', btn: 'View details', icon: KD[k].icon, accent: '#6a4fd0', auto: true, hover: '#6a4fd0', bg: '#ffffff', rad: 16, img: '',
    sB: true, sP: true, sM: true, sT: true, sD: true, sBtn: true };
}

export const styleOf = (k: CardKind, saved: CardStyle | null | undefined): FullStyle => ({ ...cdef(k), ...(saved ?? {}) });

/** What a card's button does where it is drawn: a link, a press, or nothing (the editor's preview). */
export interface CardAction { href?: string; download?: boolean; onClick?: () => void; label?: string; disabled?: boolean; testId?: string }

/**
 * His `cardHTML(k, o, c)`. Its bands go through <CardBands>, which draws them exactly as here
 * unless the page's card design in the CMS's Profile cards has sections (0218); only the Movie
 * merchandise and Design Studio library pages can have one, so every other card is drawn as before.
 * On those two pages each part also carries its key (data-part) for the design's per-part look
 * (0219), the name may be this card's own words and the button may wear an icon (PartText,
 * PartIcon); with no design they draw exactly what the card draws.
 */
export function ContentCard({ kind, item, style, imgUrl, action, after, testId }: {
  kind: CardKind; item: Rec; style: CardStyle | null | undefined;
  /** The card's own picture, else the item's; the icon when neither. */
  imgUrl: string | null;
  action?: CardAction; after?: ReactNode; testId?: string;
}): React.ReactElement {
  const K = KD[kind];
  const c = styleOf(kind, style);
  const page = kind === 'merch' || kind === 'ds' ? kind : null;
  const part = (k: string): string | undefined => (page === null ? undefined : k);
  const name = s(item, K.t);
  const hv = c.auto ? c.accent : c.hover;
  const sub = c.sub || K.sub(item);
  const bd = c.badge || K.badge(item);
  const label = action?.label ?? (c.btn || 'View details');
  const icon = page === null ? null : <PartIcon page={page} k="button" />;
  const btn = !c.sBtn ? null
    : action?.href !== undefined && action.disabled !== true
      ? <a className={cx('cpv-btn')} href={action.href} download={action.download === true ? '' : undefined} data-testid={action.testId} data-part={part('button')}
          style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: 10, borderRadius: 9, padding: 8, color: '#fff', font: '600 12px var(--cms-fb)', background: 'var(--cms-ac)' }}>{icon}{label}</a>
      : <button type="button" className={cx('cpv-btn')} onClick={action?.onClick} disabled={action?.disabled} data-testid={action?.testId} data-part={part('button')}
          style={action?.disabled === true ? { opacity: 0.6, cursor: 'default' } : undefined}>{icon}{label}</button>;
  return (
    <div className={cx('cpv')} data-card data-testid={testId} data-kind={kind}
      style={{ '--cms-ac': c.accent, '--cms-r': `${c.rad}px`, borderRadius: c.rad,
        background: `radial-gradient(260px circle at var(--cms-mx,70%) var(--cms-my,20%),${hv}40,transparent 65%),${c.bg}` } as CSSProperties}>
      <CardBands page={page} tokens={{ title: name, price: K.price(item) }} tail={after} bands={[
        ['photo', <div key="photo" className={cx('cpv-im')} style={{ background: `linear-gradient(135deg,${c.accent}2e,#fff)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture from the platform's own store, by a short-lived link */}
          {imgUrl !== null ? <img src={imgUrl} alt="" /> : <Icon n={c.icon} s={32} />}
          {c.sB && bd !== '' ? <span className={cx('cpv-b')} data-part={part('badge')}>{bd}</span> : null}
        </div>],
        ['tag', c.sT && c.tag !== '' ? <div key="tag" className={cx('cpv-t')} data-part={part('tag')}>{c.tag}</div> : <div key="tag" style={{ height: 10 }} />],
        ['title', <h4 key="title" data-part={part('title')}>{page === null ? name : <PartText page={page} k="title" id={s(item, 'id')} def={name} />}</h4>],
        ['sub', <Fragment key="sub"><p data-part={part('subl')}>{sub}</p>{c.sD && c.desc !== '' ? <p data-part={part('desc')}>{c.desc}</p> : null}</Fragment>],
        ['price', c.sP || c.sM ? (
          <div key="price" className={cx('cpv-r')}>{c.sP ? <span data-part={part('amount')}>{K.price(item)}</span> : <span />}{c.sM ? <small data-part={part('meta')}>{K.meta(item)}</small> : null}</div>
        ) : null],
        ['button', btn],
      ]} />
    </div>
  );
}

/** The fonts and colours his cards read, for a card drawn outside his panel's frame. */
export const CARD_FRAME: CSSProperties = {
  '--cms-fb': "'Inter',system-ui,sans-serif", '--cms-fm': "'JetBrains Mono',ui-monospace,monospace", '--cms-fh': "'Antonio','Arial Narrow',sans-serif",
  '--cms-ac': '#6a4fd0',
} as CSSProperties;
