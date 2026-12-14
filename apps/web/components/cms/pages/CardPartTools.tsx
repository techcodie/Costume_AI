'use client';

/**
 * SIR'S PER-PART TOOLS (Costume CMS, 14 December: Profile cards, his pkTools
 * "Editing: <part>" panel; 0219).
 *
 *   PartPicker  no part chosen: his "Click any part of the card", and every
 *               part of the card as a button, so a part can be chosen from
 *               the keyboard, and the rating, which no card draws, at all
 *   PartPanel   one part: its words (for every card, or for this card only),
 *               or the sentence saying where they are changed instead; its
 *               font, colour, size, bold, italic and capitals, or for a
 *               decoration its fill, roundness and no fill; its icon; for
 *               the rating his place and look, and why no card draws one;
 *               Show this part and Reset this part
 *
 * A part is named by its key everywhere here. Words are kept as typed: the
 * field holds exactly what was typed (nothing included), and the design keeps
 * it unless it is nothing but space. A starting value nobody has chosen is
 * read from the card as drawn, so a slider shows what is applied.
 */
import { useEffect, useRef, useState } from 'react';

import { uploadImage } from '../api';
import { Btn, Sw } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { CARD_ICON_LABELS, CARD_ICON_NAMES, isCardIcon } from '../../../lib/card-icons';
import {
  CARD_FONTS, CARD_PART_LIST, CARD_WORDS_MAX, cardWords, iconPart, ICON_SIZE, isTextPart, labelPart, NO_RATING, PART_SIZE, PART_WORDS_MAX, partOf, placeRating,
  RATING_DEFAULT_SLOT, RATING_LOOK, RATING_SLOTS, RECORD_NOUN, rateLook, resetPart, showPart, STAR_SIZE, stylePart, type CardPage, type PageCardDesign,
} from '../../../lib/page-cards';

export function PartPicker({ page, d, onPick }: { page: CardPage; d: PageCardDesign; onPick: (k: string) => void }): React.ReactElement {
  const hidden = new Set(d.hide ?? []);
  return (
    <div className={cx('pk2-el')} data-testid="pk-el-picker">
      <b style={{ font: '700 13px var(--cms-fb)' }}>Click any part of the card</b>
      <p className={cx('sub')} style={{ margin: '4px 0 8px' }}>Click a part on the card to change its text, font, colour, icon or picture. Double-click a part to type its words.</p>
      <label className={cx('fl')}>Or choose a part</label>
      <div className={cx('pk2-parts')}>
        {CARD_PART_LIST[page].map((p) => (
          <button key={p.k} type="button" className={cx(hidden.has(p.k) ? 'btn g sm pk2-off' : 'btn g sm')} onClick={() => onPick(p.k)} data-testid={`pk-el-pick-${p.k}`}>{p.l}</button>
        ))}
      </div>
    </div>
  );
}

const hex = (c: string): string | null => {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
  if (m === null || m[4] === '0') return null;
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`;
};
const clamp = (n: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, Math.round(n)));

/** The part as the stage draws it now: its colour, size, fill and roundness, where it is on this card. */
function drawn(k: string): { col: string | null; sz: number | null; fill: string | null; rad: number | null } {
  const el = document.querySelector(`[data-testid="pk-stage"] [data-part="${k}"]`);
  if (el === null) return { col: null, sz: null, fill: null, rad: null };
  const cs = getComputedStyle(el);
  const sz = Number.parseFloat(cs.fontSize);
  const rad = Number.parseFloat(cs.borderTopLeftRadius);
  return { col: hex(cs.color), sz: Number.isFinite(sz) ? sz : null, fill: hex(cs.backgroundColor), rad: Number.isFinite(rad) ? rad : null };
}

/** One part's panel. Drawn with key={part and card}, so another part or card starts it afresh. */
export function PartPanel({ page, d, k, id, own, type, onChange, onDone }: {
  page: CardPage; d: PageCardDesign; k: string;
  /** The record the stage's card draws; its own words for this part (`own`). */
  id: string | null; own: string;
  /** Set when the part was double-clicked: the cursor goes to its words. */
  type: boolean;
  onChange: (next: PageCardDesign) => void; onDone: () => void;
}): React.ReactElement | null {
  const { toast } = useLayer();
  const p = partOf(page, k);
  const [start] = useState(() => drawn(k));
  const words = p?.kind === 'l' ? d.tx?.[k] ?? p.def ?? '' : p?.kind === 'f' && id !== null ? d.card?.[id]?.[k] ?? own : '';
  const [draft, setDraft] = useState(words);
  const text = useRef<HTMLInputElement>(null);
  useEffect(() => { if (type) text.current?.focus(); }, [type]);
  if (p === undefined) return null;

  const e = d.el?.[k] ?? {};
  const ico = d.ico?.[k];
  const hidden = (d.hide ?? []).includes(k);
  const noun = RECORD_NOUN[page];
  const style = (patch: Parameters<typeof stylePart>[2]): void => onChange(stylePart(d, k, patch));
  const sw = (label: string, on: boolean, set: (v: boolean) => void, testId?: string): React.ReactElement => (
    <div className={cx('row')} style={{ gap: 8, fontSize: 12.5, fontWeight: 600 }} data-testid={testId}><Sw on={on} label={label} onChange={set} />{label}</div>
  );

  let say: React.ReactElement | null = null;
  if (p.kind === 'l' || (p.kind === 'f' && id !== null)) {
    const all = p.kind === 'l';
    say = (
      <div style={{ marginBottom: 10 }}>
        <label className={cx('fl')} htmlFor="pk-pt">{all ? 'Text (all cards)' : 'Text (this card only)'}</label>
        <input id="pk-pt" ref={text} type="text" maxLength={all ? PART_WORDS_MAX : CARD_WORDS_MAX} value={draft} data-testid="pk-el-text"
          onChange={(ev) => { const v = ev.target.value; setDraft(v); onChange(all ? labelPart(d, k, v) : cardWords(d, id ?? '', k, v, own)); }} />
        <p className={cx('sub')} style={{ margin: '4px 0 0' }}>{all ? `Changes these words on every card. Left empty, the card says “${p.def ?? ''}” again.` : `Changes this card only. Left empty, the card shows the ${noun}'s own words again.`}</p>
      </div>
    );
  } else if (p.kind === 'r') {
    say = <p className={cx('sub')} style={{ margin: '0 0 10px' }} data-testid="pk-el-why">The {p.l.toLowerCase()} is the {noun}&apos;s own, so it is changed on the {noun} itself; here you change how it looks.</p>;
  } else if (p.kind === 'c') {
    say = <p className={cx('sub')} style={{ margin: '0 0 10px' }} data-testid="pk-el-why">This card&apos;s {p.l.toLowerCase()} is kept with the {noun}: change it in Our content, on the {noun}&apos;s Edit card; here you change how it looks.</p>;
  }

  let look: React.ReactElement | null = null;
  if (isTextPart(p)) {
    look = (
      <div className={cx('g2')}>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="pk-pf">Font</label>
          <select id="pk-pf" value={e.f ?? ''} onChange={(ev) => style({ f: ev.target.value === '' ? undefined : ev.target.value })} data-testid="pk-el-font">
            <option value="">Card default</option>
            {Object.keys(CARD_FONTS).map((f) => <option key={f} value={f} style={{ fontFamily: CARD_FONTS[f] }}>{f}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="pk-pc">Text colour</label>
          <input id="pk-pc" type="color" value={e.col ?? start.col ?? '#111111'} onChange={(ev) => style({ col: ev.target.value })} style={{ height: 34, padding: 3, width: '100%' }} data-testid="pk-el-col" /></div>
        <div><label className={cx('fl')} htmlFor="pk-ps">Size</label>
          <input id="pk-ps" type="range" min={PART_SIZE[0]} max={PART_SIZE[1]} value={e.sz ?? clamp(start.sz ?? 14, PART_SIZE)} onChange={(ev) => style({ sz: Number(ev.target.value) })} data-testid="pk-el-sz" /></div>
        {sw('Bold', e.b === true, (v) => style({ b: v }))}
        {sw('Italic', e.i === true, (v) => style({ i: v }))}
        {sw('Capitals', e.u === true, (v) => style({ u: v }))}
      </div>
    );
  } else if (p.kind === 'x') {
    look = (
      <div className={cx('g2')}>
        <div><label className={cx('fl')} htmlFor="pk-pfill">Fill colour</label>
          <input id="pk-pfill" type="color" value={e.col ?? start.fill ?? '#ffffff'} onChange={(ev) => style({ col: ev.target.value })} style={{ height: 34, padding: 3, width: '100%' }} data-testid="pk-el-fill" /></div>
        <div><label className={cx('fl')} htmlFor="pk-prad">Corner roundness</label>
          <input id="pk-prad" type="range" min={0} max={40} value={e.rad ?? clamp(start.rad ?? 17, [0, 40])} onChange={(ev) => style({ rad: Number(ev.target.value) })} data-testid="pk-el-rad" /></div>
        {sw('No fill (transparent)', e.tr === true, (v) => style({ tr: v }))}
      </div>
    );
  }

  const icon = p.icon === undefined ? null : (
    <div className={cx('pk2-ic')} data-testid="pk-el-icon-block">
      <div className={cx('g2')}>
        <div><label className={cx('fl')} htmlFor="pk-pi">Icon or image</label>
          <select id="pk-pi" value={ico?.lib ?? ''} data-testid="pk-el-icon"
            onChange={(ev) => { const v = ev.target.value; onChange(isCardIcon(v) ? iconPart(d, k, { lib: v }) : iconPart(d, k, null)); }}>
            <option value="">{ico?.img !== undefined ? 'Your picture' : 'Default icon'}</option>
            {CARD_ICON_NAMES.map((n) => <option key={n} value={n}>{CARD_ICON_LABELS[n]}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="pk-pis">Icon size</label>
          <input id="pk-pis" type="range" min={ICON_SIZE[0]} max={ICON_SIZE[1]} value={ico?.sz ?? clamp(p.icon, ICON_SIZE)} onChange={(ev) => onChange(iconPart(d, k, { sz: Number(ev.target.value) }))} data-testid="pk-el-icon-sz" /></div>
      </div>
      <div className={cx('row')} style={{ gap: 8, marginTop: 6 }}>
        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload a picture for this icon" data-testid="pk-el-icon-file" onChange={(ev) => {
          const file = ev.target.files?.[0];
          if (file === undefined) return;
          void uploadImage(file, 'page_card').then((u) => { if (u.url === null) { toast(u.error ?? 'The picture was not stored.'); return; } onChange(iconPart(d, k, { img: u.url })); toast('Picture added'); });
        }} />
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => onChange(iconPart(d, k, null))} disabled={ico === undefined} testId="pk-el-icon-default">Use default</Btn>
      </div>
      <p className={cx('sub')} style={{ margin: '4px 0 0' }}>Upload a JPG, PNG or WebP picture.</p>
      {p.button === true ? sw('Picture fills the whole button', ico?.cover === true, (v) => onChange(iconPart(d, k, { cover: v })), 'pk-el-cover') : null}
    </div>
  );

  const slots = RATING_SLOTS[page];
  const rt = { ...RATING_LOOK, ...(d.rt ?? {}) };
  const rating = p.kind !== 'rt' || slots === undefined ? null : (
    <div className={cx('pk2-ic')} data-testid="pk-el-rating">
      <p className={cx('sub')} style={{ margin: '0 0 8px', color: '#8a5a00' }} data-testid="pk-el-no-rating">{NO_RATING[page]}</p>
      <label className={cx('fl')} htmlFor="pk-ppos">Place the rating</label>
      <select id="pk-ppos" value={d.pos?.rating ?? RATING_DEFAULT_SLOT[page] ?? ''} onChange={(ev) => onChange(placeRating(d, ev.target.value))} data-testid="pk-el-place">
        {slots.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
      </select>
      <div className={cx('g2')} style={{ marginTop: 8 }}>
        {sw('Show stars', rt.stars, (v) => onChange(rateLook(d, { stars: v })))}
        {sw('Show number', rt.num, (v) => onChange(rateLook(d, { num: v })))}
        {sw('Show review count', rt.cnt, (v) => onChange(rateLook(d, { cnt: v })))}
        <div><label className={cx('fl')} htmlFor="pk-pss">Star size</label>
          <input id="pk-pss" type="range" min={STAR_SIZE[0]} max={STAR_SIZE[1]} value={rt.ss} onChange={(ev) => onChange(rateLook(d, { ss: Number(ev.target.value) }))} data-testid="pk-el-ss" /></div>
        <div><label className={cx('fl')} htmlFor="pk-psc">Star colour</label>
          <input id="pk-psc" type="color" value={rt.sc} onChange={(ev) => onChange(rateLook(d, { sc: ev.target.value }))} style={{ height: 34, padding: 3, width: '100%' }} data-testid="pk-el-sc" /></div>
      </div>
    </div>
  );

  return (
    <div className={cx('pk2-el')} data-testid="pk-el-panel" data-part={k}>
      <div className={cx('row')} style={{ marginBottom: 8 }}><b style={{ font: '700 13px var(--cms-fb)' }}>Editing: {p.l}</b><span className={cx('sp')} /><Btn c="g sm" onClick={onDone} testId="pk-el-done">Done</Btn></div>
      {say}
      {look}
      {icon}
      {rating}
      <div className={cx('row')} style={{ marginTop: 10, gap: 8 }}>
        {sw('Show this part', !hidden, (v) => onChange(showPart(d, k, v)), 'pk-el-show')}
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => { onChange(resetPart(d, k, id)); setDraft(p.kind === 'l' ? p.def ?? '' : own); }} testId="pk-el-reset">Reset this part</Btn>
      </div>
    </div>
  );
}
