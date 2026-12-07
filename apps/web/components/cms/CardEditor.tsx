'use client';

/**
 * SIR'S CARD EDITOR (`cardEdit(k, item)` in design/uploads/costume-cms-7dec.html):
 * a drawer with the card's live preview at its top, then three tabs —
 * Content (title, subtitle, tag, badge, button label, description, card
 * image), Style and icons (icon, accent, hover glow, background, roundness,
 * and what shows on the card) and Details (the record itself) — and Save
 * card, Reset style, Cancel.
 *
 * Generic over his seven kinds (cards.tsx `KD`). For this group's three
 * (design, merchandise, component) Save card writes the style AND the
 * record's fields in one act, one audit row (PUT /api/admin/cms/cards/…).
 * Another group's page passes `saveDetails` to save its record its own way;
 * without it, Details is shown and not editable here.
 *
 * Reset style puts his defaults back in the editor; nothing is stored until
 * Save card, as in his file.
 */
import { useMemo, useState } from 'react';

import { Btn, Sw, Tabs } from './bits';
import { CARD_ICONS, ContentCard, KD, cdef, styleOf, type CardKind, type FullStyle, type Rec } from './cards';
import { uploadCmsImage, type CardStyle } from './content';
import { cx } from './format';
import { Icon } from './icons';
import { Drawer, useLayer } from './layer';

const OWN: readonly CardKind[] = ['ds', 'merch', 'comp'];

export function CardEditor({ kind, item, style, cardImgUrl, itemImgUrl, options = {}, saveDetails, onSaved }: {
  kind: CardKind;
  item: Rec & { id: string };
  style: CardStyle | null;
  cardImgUrl: string | null;
  itemImgUrl: string | null;
  /** Lists a field's select offers that are the calling page's own data (cities, brands). */
  options?: Readonly<Record<string, readonly string[]>>;
  saveDetails?: (d: Rec) => Promise<string | null>;
  onSaved: () => void;
}): React.ReactElement {
  const K = KD[kind];
  const { close, toast } = useLayer();
  const [c, setC] = useState<FullStyle>(() => styleOf(kind, style));
  const [d, setD] = useState<Rec>(() => Object.fromEntries(K.fields.map((f) => [f.k, item[f.k] ?? (f.t === 'number' ? 0 : '')])));
  const [imgUrl, setImgUrl] = useState<string | null>(c.img !== '' ? cardImgUrl : null);
  const [tab, setTab] = useState('c');
  const [busy, setBusy] = useState(false);
  const own = OWN.includes(kind);
  const detailsEditable = own || saveDetails !== undefined;
  const preview = useMemo(() => ({ ...item, ...d }), [item, d]);
  const set = <K2 extends keyof FullStyle>(k: K2, v: FullStyle[K2]): void => setC((x) => ({ ...x, [k]: v, ...(k === 'accent' && x.auto ? { hover: v as string } : {}) }));
  const setField = (k: string, v: string | number): void => setD((x) => ({ ...x, [k]: v }));

  const pickImage = async (file: File | null): Promise<void> => {
    if (file === null) return;
    const up = await uploadCmsImage(file, 'card');
    if (up.error !== null || up.sha === null) { toast(up.error ?? 'The image was not stored.'); return; }
    set('img', up.sha);
    setImgUrl(up.url);
  };

  const save = async (): Promise<void> => {
    if (kind === 'merch' && Number(d['price']) < 2000) { toast('Merchandise prices start at ₹2,000'); return; }
    if (String(d[K.t] ?? '').trim() === '') { toast('Add a title'); return; }
    setBusy(true);
    let error: string | null = null;
    if (!own && saveDetails !== undefined) error = await saveDetails(d);
    if (error === null) {
      const details = kind === 'ds' ? { title: d['title'], cat: d['cat'], price: Number(d['price']), status: d['status'] }
        : kind === 'merch' ? { name: d['name'], type: d['type'], price: Number(d['price']), moq: Number(d['moq']), stock: Number(d['stock']), tpl: d['tpl'], status: d['status'] }
          : kind === 'comp' ? { name: d['name'], cat: d['cat'], era: d['era'], region: d['region'] ?? '', status: d['status'] } : undefined;
      const r = await fetch(`/api/admin/cms/cards/${kind}/${encodeURIComponent(item.id)}`, {
        method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ style: c, ...(details === undefined ? {} : { details }) }),
      }).catch(() => null);
      const answer = r === null ? null : ((await r.json().catch(() => null)) as { error?: string } | null);
      if (r === null || !r.ok) error = answer?.error ?? 'Nothing was changed.';
    }
    setBusy(false);
    if (error !== null) { toast(error); return; }
    toast('Card saved. It now shows this way in the Studio');
    close();
    onSaved();
  };

  const inp = (l: string, key: 'sub' | 'tag' | 'badge' | 'btn', ph = ''): React.ReactElement => (
    <div><label className={cx('fl')} htmlFor={`ce-${key}`}>{l}</label>
      <input id={`ce-${key}`} type="text" value={c[key]} placeholder={ph} maxLength={80} onChange={(e) => set(key, e.target.value)} data-ce={key} /></div>
  );
  const tog = (l: string, key: 'auto' | 'sB' | 'sT' | 'sD' | 'sP' | 'sM' | 'sBtn'): React.ReactElement => (
    <label className={cx('row')} style={{ gap: 8, fontSize: 12.5, fontWeight: 600 }}>
      <Sw on={c[key]} onChange={(v) => setC((x) => ({ ...x, [key]: v, ...(key === 'auto' && v ? { hover: x.accent } : {}) }))} label={l} />{l}
    </label>
  );
  const field = (f: (typeof K.fields)[number]): React.ReactElement => {
    const v = d[f.k];
    const id = `cd-${f.k}`;
    const list = f.o ?? options[f.k];
    const locked = f.readOnly === true || !detailsEditable;
    const input = f.t === 'select' && list !== undefined && !locked
      ? <select id={id} value={String(v ?? '')} onChange={(e) => setField(f.k, e.target.value)} data-cd={f.k}>
          {(list.includes(String(v ?? '')) || v === '' ? list : [String(v), ...list]).map((q) => <option key={q}>{q}</option>)}
        </select>
      : <input id={id} type={f.t === 'number' ? 'number' : 'text'} value={String(v ?? '')} readOnly={locked} disabled={locked} data-cd={f.k}
          onChange={(e) => setField(f.k, f.t === 'number' ? (e.target.value === '' ? 0 : Number(e.target.value)) : e.target.value)} />;
    return <div key={f.k} style={f.half ? undefined : { gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor={id}>{f.l}</label>{input}</div>;
  };

  return (
    <Drawer title={`Edit ${K.nm.toLowerCase()}`} sub="What you change here is what users see on the card" testId="cms-card-editor"
      foot={<>
        <Btn c="vi" onClick={() => void save()} disabled={busy} testId="cms-card-save">Save card</Btn>
        <Btn onClick={() => { setC(cdef(kind)); setImgUrl(null); }} testId="cms-card-reset">Reset style</Btn>
        <Btn onClick={close}>Cancel</Btn>
      </>}>
      <div style={{ position: 'sticky', top: -16, zIndex: 2, background: '#fff', padding: '4px 0 12px' }}>
        <div style={{ maxWidth: 260, margin: '0 auto' }} data-testid="cms-card-preview">
          <ContentCard kind={kind} item={preview} style={c} imgUrl={imgUrl ?? itemImgUrl} />
        </div>
        <p className={cx('sub')} style={{ textAlign: 'center', marginTop: 6 }}>Live preview. Move the mouse over the card to see the hover glow.</p>
      </div>
      <Tabs tabs={[{ k: 'c', l: 'Content' }, { k: 's', l: 'Style and icons' }, { k: 'd', l: 'Details' }]} cur={tab} onPick={setTab} />
      {tab === 'c' ? (
        <div className={cx('g2')}>
          <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="ce-title">Title</label>
            <input id="ce-title" type="text" value={String(d[K.t] ?? '')} onChange={(e) => setField(K.t, e.target.value)} disabled={!detailsEditable} data-cd={K.t} /></div>
          {inp('Subtitle (blank uses the default)', 'sub')}
          {inp('Tag above the title', 'tag', 'e.g. Bestseller')}
          {inp('Badge on the image', 'badge', 'e.g. Made to measure')}
          {inp('Button label', 'btn')}
          <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="ce-desc">Short description</label>
            <textarea id="ce-desc" rows={3} value={c.desc} maxLength={400} onChange={(e) => set('desc', e.target.value)} data-ce="desc" /></div>
          <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="ceimg">Card image</label>
            <div className={cx('row')}>
              <input type="file" accept="image/jpeg,image/png,image/webp" id="ceimg" style={{ flex: 1 }} onChange={(e) => void pickImage(e.target.files?.[0] ?? null)} />
              <Btn c="g sm" onClick={() => { set('img', ''); setImgUrl(null); }}>Remove image</Btn>
            </div></div>
        </div>
      ) : null}
      {tab === 's' ? (
        <>
          <div className={cx('g2')}>
            <div><label className={cx('fl')}>Icon (shown when there is no image)</label>
              <div className={cx('tg')} role="group" aria-label="Icon">
                {CARD_ICONS.map((n) => (
                  <button key={n} type="button" className={cx(`btn ${c.icon === n ? 'vi' : 'g'} sm`)} aria-pressed={c.icon === n} title={n} onClick={() => set('icon', n)} data-ceic={n}>
                    <Icon n={n} s={15} />
                  </button>
                ))}
              </div></div>
            <div><label className={cx('fl')} htmlFor="ce-accent">Accent colour (badge, tag, button)</label>
              <input id="ce-accent" type="color" value={c.accent} onChange={(e) => set('accent', e.target.value)} style={{ height: 38, padding: 3 }} /></div>
            <div><label className={cx('fl')} htmlFor="ce-hover">Hover glow colour</label>
              <input id="ce-hover" type="color" value={c.hover} onChange={(e) => set('hover', e.target.value)} style={{ height: 38, padding: 3 }} /></div>
            <div style={{ alignSelf: 'end' }}>{tog('Hover glow follows the accent (automatic)', 'auto')}</div>
            <div><label className={cx('fl')} htmlFor="ce-bg">Card background</label>
              <input id="ce-bg" type="color" value={c.bg} onChange={(e) => set('bg', e.target.value)} style={{ height: 38, padding: 3 }} /></div>
            <div><label className={cx('fl')} htmlFor="ce-rad">Corner roundness</label>
              <input id="ce-rad" type="range" min={0} max={28} value={c.rad} onChange={(e) => set('rad', Number(e.target.value))} /></div>
          </div>
          <h4 className={cx('ch')} style={{ marginTop: 16 }}>Show on the card</h4>
          <div className={cx('g2')} style={{ gap: 10 }}>
            {tog('Badge', 'sB')}{tog('Tag', 'sT')}{tog('Description', 'sD')}{tog('Price', 'sP')}{tog('Meta line', 'sM')}{tog('Button', 'sBtn')}
          </div>
        </>
      ) : null}
      {tab === 'd' ? (
        <>
          <p className={cx('sub')} style={{ marginBottom: 8 }}>
            {detailsEditable ? 'The underlying record, as stored in the Studio.' : 'The underlying record, as stored in the Studio. Change it on its own page.'}
          </p>
          <div className={cx('g2')}>{K.fields.map(field)}</div>
        </>
      ) : null}
    </Drawer>
  );
}
