'use client';

/**
 * SIR'S SECTIONS TOOLS (Costume CMS, 14 December: Profile cards; 0218): his
 * pkSecList, pkSecPanel and pkAddSec.
 *
 *   SectionList   "Every card is made of sections": each band with its colour,
 *                 its name, "(yours)" and "hidden", ▲ ▼ and Hide / Show, and
 *                 "+ Add a section"
 *   SectionPanel  one band: its name, background, roundness and space above
 *                 and below; for a section of yours, what is inside it; Show
 *                 this section, Move up, Move down, and Delete section (yours)
 *                 or Reset section (the card's own)
 *   AddSection    his "Add a section" dialog: a name, where it goes, and the
 *                 first thing inside
 *
 * A band is named by its id everywhere here, never by its place or its name:
 * two sections may share a name, and "Place it after" offers each one by id.
 * The things inside a section are keyed by ids minted here and never stored,
 * so typing into one never remounts it.
 */
import { useState } from 'react';

import { uploadImage } from '../api';
import { Btn, Sw } from '../bits';
import { cx } from '../format';
import { Modal, useLayer } from '../layer';
import {
  BLOCK_NAMES, CARD_TOKENS, MAX_BLOCKS, MAX_SECTIONS, newBlock, resolveSections, SEC_COLOURS, type CardPage, type CardSections, type SecBlock, type SecBlockKind, type SecStyle,
} from '../../../lib/page-cards';

export function SectionList({ page, sec, selected, onSelect, onMove, onToggle, onAdd }: {
  page: CardPage; sec: CardSections | undefined; selected: string | null;
  onSelect: (id: string) => void; onMove: (id: string, by: -1 | 1) => void; onToggle: (id: string) => void; onAdd: (after: string) => void;
}): React.ReactElement {
  const r = resolveSections(page, sec);
  const last = r.ids[r.ids.length - 1] ?? '';
  return (
    <div data-testid="pk-sections">
      <h4>Sections</h4>
      <p className={cx('sub')} style={{ margin: '-2px 0 8px' }}>Every card is made of sections. Switch on &quot;Sections&quot; above the card to see them on the card.</p>
      {r.ids.map((id, i) => {
        const label = r.label(id);
        return (
          // The whole row opens the band, as his does; its name is the button a keyboard reaches.
          <div key={id} className={cx(`pk2-secrow${selected === id ? ' on' : ''}`)} data-sec={id} data-testid="pk-sec-row" onClick={() => onSelect(id)}>
            <i style={{ background: SEC_COLOURS[i % SEC_COLOURS.length] }} />
            <button type="button" className={cx('pk2-secname')} aria-pressed={selected === id} onClick={(e) => { e.stopPropagation(); onSelect(id); }}>
              {label}{r.custom(id) !== null ? <span className={cx('x')}> (yours)</span> : null}{r.hidden(id) ? <span className={cx('x')}> hidden</span> : null}
            </button>
            <button type="button" className={cx('btn g sm')} aria-label={`Move ${label} up`} onClick={(e) => { e.stopPropagation(); onMove(id, -1); }}>▲</button>
            <button type="button" className={cx('btn g sm')} aria-label={`Move ${label} down`} onClick={(e) => { e.stopPropagation(); onMove(id, 1); }}>▼</button>
            <button type="button" className={cx('btn g sm')} onClick={(e) => { e.stopPropagation(); onToggle(id); }} data-testid="pk-sec-hide">{r.hidden(id) ? 'Show' : 'Hide'}</button>
          </div>
        );
      })}
      <Btn c="vi sm" onClick={() => onAdd(last)} disabled={(sec?.custom ?? []).length >= MAX_SECTIONS} testId="pk-sec-add" style={{ marginTop: 4 }}>+ Add a section</Btn>
      {(sec?.custom ?? []).length >= MAX_SECTIONS ? <p className={cx('sub')} style={{ margin: '4px 0 0' }}>A card has at most {MAX_SECTIONS} sections of your own.</p> : null}
    </div>
  );
}

/** His "Add a section" dialog. */
export function AddSection({ page, sec, after, onAdd }: {
  page: CardPage; sec: CardSections | undefined; after: string; onAdd: (name: string, after: string, first: SecBlockKind) => void;
}): React.ReactElement {
  const { close } = useLayer();
  const r = resolveSections(page, sec);
  const [name, setName] = useState('New section');
  const [at, setAt] = useState(r.ids.includes(after) ? after : (r.ids[r.ids.length - 1] ?? ''));
  const [first, setFirst] = useState<SecBlockKind>('text');
  const go = (): void => { onAdd(name, at, first); close(); };
  return (
    <Modal title="Add a section" sub="A section is a band on the card. Put text, tags, a button or a picture in it." testId="pk-add-section"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" onClick={go} testId="pk-add-section-go">Add section</Btn></>}>
      <form className={cx('g2')} onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="pk-as-name">Section name</label>
          <input id="pk-as-name" type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} data-testid="pk-as-name" /></div>
        <div><label className={cx('fl')} htmlFor="pk-as-after">Place it after</label>
          <select id="pk-as-after" value={at} onChange={(e) => setAt(e.target.value)} data-testid="pk-as-after">
            {r.ids.map((id) => <option key={id} value={id}>{r.label(id)}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="pk-as-first">First thing inside</label>
          <select id="pk-as-first" value={first} onChange={(e) => setFirst(e.target.value as SecBlockKind)} data-testid="pk-as-first">
            {BLOCK_NAMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></div>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

let seq = 0;
const rowId = (): string => { seq += 1; return `b${seq}`; };

/** One band's panel, his pkSecPanel. Drawn with key={id}, so another band starts it afresh. */
export function SectionPanel({ page, sec, id, onDone, onRename, onStyle, onToggle, onMove, onBlocks, onDelete, onReset }: {
  page: CardPage; sec: CardSections | undefined; id: string;
  onDone: () => void; onRename: (name: string) => void; onStyle: (patch: SecStyle) => void; onToggle: () => void; onMove: (by: -1 | 1) => void;
  onBlocks: (blocks: SecBlock[]) => void; onDelete: () => void; onReset: () => void;
}): React.ReactElement {
  const { toast } = useLayer();
  const r = resolveSections(page, sec);
  const custom = r.custom(id);
  const st = r.style(id);
  const hidden = r.hidden(id);
  const blocks = custom?.blocks ?? [];
  // The rows' own ids, never stored: minted here and moved with their row.
  const [keys, setKeys] = useState<string[]>(() => blocks.map(rowId));
  const rows = keys.length === blocks.length ? keys : blocks.map((_, i) => keys[i] ?? rowId());
  if (rows !== keys) setKeys(rows);
  // The name as typed: a card band renamed to nothing has its own name again, but the field keeps what is typed.
  const [name, setName] = useState(custom?.name ?? (sec?.names?.[id] ?? r.label(id)));

  const change = (next: SecBlock[], nextKeys: string[]): void => { setKeys(nextKeys); onBlocks(next); };
  const field = (i: number, patch: Partial<SecBlock>): void => change(blocks.map((b, j) => (j === i ? ({ ...b, ...patch } as SecBlock) : b)), rows);
  const move = (i: number, by: -1 | 1): void => {
    const j = i + by;
    if (j < 0 || j >= blocks.length) return;
    const b = blocks.slice(); const k = rows.slice();
    const [mb] = b.splice(i, 1); const [mk] = k.splice(i, 1);
    if (mb === undefined || mk === undefined) return;
    b.splice(j, 0, mb); k.splice(j, 0, mk);
    change(b, k);
  };
  const tokens = CARD_TOKENS[page].map((t) => `{${t}}`);
  const tokenLine = tokens.length > 1 ? `${tokens.slice(0, -1).join(', ')} or ${tokens[tokens.length - 1] ?? ''}` : tokens.join('');

  const blockRow = (b: SecBlock, i: number, key: string): React.ReactElement => {
    const f = `pk-b-${key}`;
    let body: React.ReactElement | null = null;
    if (b.t === 'text') {
      body = (<>
        <input type="text" maxLength={200} aria-label="Text" value={b.v} onChange={(e) => field(i, { v: e.target.value })} data-testid="pk-blk-v" />
        <div className={cx('g2')} style={{ marginTop: 6 }}>
          <div><label className={cx('fl')} htmlFor={`${f}-sz`}>Size</label><input id={`${f}-sz`} type="range" min={10} max={28} value={b.sz ?? 13} onChange={(e) => field(i, { sz: Number(e.target.value) })} /></div>
          <div><label className={cx('fl')} htmlFor={`${f}-col`}>Colour</label><input id={`${f}-col`} type="color" value={b.col ?? '#666666'} onChange={(e) => field(i, { col: e.target.value })} style={{ height: 30, padding: 2, width: '100%' }} /></div>
          <div className={cx('row')} style={{ gap: 8, fontSize: 12, fontWeight: 600 }}><Sw on={b.b === true} label="Bold" onChange={(on) => field(i, { b: on })} />Bold</div>
          <select aria-label="Align" value={b.al ?? 'left'} onChange={(e) => field(i, { al: e.target.value as 'left' | 'center' | 'right' })}>
            {(['left', 'center', 'right'] as const).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </>);
    } else if (b.t === 'tags') {
      body = <input type="text" maxLength={200} aria-label="Tags" placeholder="Separate with commas" value={b.v} onChange={(e) => field(i, { v: e.target.value })} data-testid="pk-blk-v" />;
    } else if (b.t === 'btn') {
      body = (<>
        <input type="text" maxLength={60} aria-label="Button text" value={b.v} onChange={(e) => field(i, { v: e.target.value })} data-testid="pk-blk-v" />
        <div className={cx('g2')} style={{ marginTop: 6 }}>
          <div className={cx('row')} style={{ gap: 8, fontSize: 12, fontWeight: 600 }}><Sw on={b.o === true} label="Outline" onChange={(on) => field(i, { o: on })} />Outline</div>
          <input type="color" aria-label="Button colour" value={b.col ?? '#111111'} onChange={(e) => field(i, { col: e.target.value })} style={{ height: 30, padding: 2, width: '100%' }} />
        </div>
      </>);
    } else if (b.t === 'img') {
      body = (<>
        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Picture" data-testid="pk-blk-img" onChange={(e) => {
          const file = e.target.files?.[0];
          if (file === undefined) return;
          void uploadImage(file, 'page_card').then((u) => { if (u.url === null) { toast(u.error ?? 'The picture was not stored.'); return; } field(i, { img: u.url }); toast('Picture added'); });
        }} />
        <div className={cx('g2')} style={{ marginTop: 6 }}>
          <div><label className={cx('fl')} htmlFor={`${f}-h`}>Height</label><input id={`${f}-h`} type="range" min={40} max={260} value={b.h ?? 120} onChange={(e) => field(i, { h: Number(e.target.value) })} /></div>
          <div><label className={cx('fl')} htmlFor={`${f}-rad`}>Roundness</label><input id={`${f}-rad`} type="range" min={0} max={40} value={b.rad ?? 12} onChange={(e) => field(i, { rad: Number(e.target.value) })} /></div>
        </div>
      </>);
    } else if (b.t === 'sp') {
      body = <><label className={cx('fl')} htmlFor={`${f}-h`}>Height</label><input id={`${f}-h`} type="range" min={4} max={60} value={b.h ?? 12} onChange={(e) => field(i, { h: Number(e.target.value) })} /></>;
    }
    const kind = BLOCK_NAMES.find(([k]) => k === b.t)?.[1] ?? b.t;
    return (
      <div key={key} className={cx('pk2-blk')} data-testid="pk-blk" data-kind={b.t}>
        <div className={cx('row')} style={{ marginBottom: body === null ? 0 : 6 }}>
          <b style={{ font: '700 11px var(--cms-fm)', textTransform: 'uppercase', letterSpacing: '.06em' }}>{kind}</b><span className={cx('sp')} />
          <button type="button" className={cx('btn g sm')} aria-label={`Move this ${kind.toLowerCase()} up`} onClick={() => move(i, -1)}>▲</button>
          <button type="button" className={cx('btn g sm')} aria-label={`Move this ${kind.toLowerCase()} down`} onClick={() => move(i, 1)}>▼</button>
          <button type="button" className={cx('btn g sm')} onClick={() => change(blocks.filter((_, j) => j !== i), rows.filter((_, j) => j !== i))}>Remove</button>
        </div>
        {body}
      </div>
    );
  };

  return (
    <div className={cx('pk2-el')} data-testid="pk-sec-panel" data-sec={id}>
      <div className={cx('row')} style={{ marginBottom: 8 }}><b style={{ font: '700 13px var(--cms-fb)' }}>Section: {r.label(id)}</b><span className={cx('sp')} /><Btn c="g sm" onClick={onDone} testId="pk-sec-done">Done</Btn></div>
      <div className={cx('g2')}>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="pk-sn">Section name</label>
          <input id="pk-sn" type="text" maxLength={40} value={name} onChange={(e) => { setName(e.target.value); onRename(e.target.value); }} data-testid="pk-sec-name" /></div>
        <div><label className={cx('fl')} htmlFor="pk-sbg">Background</label>
          <div className={cx('row')} style={{ gap: 6 }}>
            <input id="pk-sbg" type="color" value={st.bg ?? '#ffffff'} onChange={(e) => onStyle({ bg: e.target.value })} style={{ height: 34, padding: 3, flex: 1 }} data-testid="pk-sec-bg" />
            <Btn c="g sm" onClick={() => onStyle({ bg: null })} testId="pk-sec-bg-none">None</Btn>
          </div></div>
        <div><label className={cx('fl')} htmlFor="pk-srad">Roundness</label><input id="pk-srad" type="range" min={0} max={30} value={st.rad ?? 0} onChange={(e) => onStyle({ rad: Number(e.target.value) })} /></div>
        <div><label className={cx('fl')} htmlFor="pk-spt">Space above</label><input id="pk-spt" type="range" min={0} max={40} value={st.pt ?? 0} onChange={(e) => onStyle({ pt: Number(e.target.value) })} data-testid="pk-sec-pt" /></div>
        <div><label className={cx('fl')} htmlFor="pk-spb">Space below</label><input id="pk-spb" type="range" min={0} max={40} value={st.pb ?? 0} onChange={(e) => onStyle({ pb: Number(e.target.value) })} /></div>
      </div>
      {custom === null ? null : (
        <div className={cx('pk2-ic')} style={{ marginTop: 10 }}>
          <label className={cx('fl')}>What is inside this section</label>
          {blocks.length === 0 ? <p className={cx('sub')}>Empty. Add something below.</p> : blocks.map((b, i) => blockRow(b, i, rows[i] ?? `b-${i}`))}
          <div className={cx('row')} style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {BLOCK_NAMES.map(([k, l]) => (
              <Btn key={k} c="g sm" disabled={blocks.length >= MAX_BLOCKS} onClick={() => change([...blocks, newBlock(k)], [...rows, rowId()])} testId={`pk-blk-add-${k}`}>+ {l}</Btn>
            ))}
          </div>
          <p className={cx('sub')} style={{ margin: '6px 0 0' }}>Type {tokenLine} to fill in each card&apos;s own details.</p>
        </div>
      )}
      <div className={cx('row')} style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
        <div className={cx('row')} style={{ gap: 8, fontSize: 12.5, fontWeight: 600 }} data-testid="pk-sec-show"><Sw on={!hidden} label="Show this section" onChange={() => onToggle()} />Show this section</div>
        <span className={cx('sp')} />
        <Btn c="g sm" onClick={() => onMove(-1)}>Move up</Btn>
        <Btn c="g sm" onClick={() => onMove(1)}>Move down</Btn>
        {custom !== null ? <Btn c="g sm" onClick={onDelete} testId="pk-sec-delete">Delete section</Btn> : <Btn c="g sm" onClick={() => { onReset(); setName(resolveSections(page, undefined).label(id)); }} testId="pk-sec-reset">Reset section</Btn>}
      </div>
    </div>
  );
}
