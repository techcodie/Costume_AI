'use client';

/**
 * CLOSET — sir's prototype (My Library ▸ Closet): the Wardrobe in his garment categories, the Work canvas where
 * pieces are planned on the week's days and on occasions, the Look workspace that arranges them on a board, and the
 * Lookbook. Every piece and look is the studio's own (/api/closet); nothing is pre-filled.
 *
 * Identity, never position: pieces, looks and slots are addressed by id and name.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  ALL_COLOUR, CANVAS_OCCASIONS, DAYS, EARLIER, GROUPS, MOODS, NO_COLOUR, PICKER_COLOUR, PIECE_OCCASIONS, SHAPES,
  averageColour, firstPlaces, isAccessory, shapeOf, slotLabel,
  type ClosetBoard, type Look, type Piece, type Place,
} from '../lib/closet';
import { addedBy, downloadCsv } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';

type Tab = 'wardrobe' | 'canvas' | 'lookbook';
interface Draft { lookId: string | null; name: string; slot: string; notes: string; tags: string[]; items: Place[] }

const JSON_HEAD = { 'content-type': 'application/json' };

function Art({ piece, size }: { piece: Piece; size?: 'xs' | 'sm' | 'lg' | 'mini' }): React.ReactElement {
  const colour = piece.colour ?? NO_COLOUR;
  return (
    <span className={`clos-art${size === undefined ? '' : ` clos-m-${size}`}`} style={{ '--g': colour } as React.CSSProperties}>
      {piece.imageUrl !== null ? <img src={piece.imageUrl} alt="" draggable={false} /> : (
        <svg viewBox="0 0 64 64" fill={colour} stroke="rgba(0,0,0,.3)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
          {SHAPES[shapeOf(piece)].map((s) => <path key={s.d} d={s.d} {...(s.line === true ? { fill: 'none' } : {})} {...(s.wide === true ? { strokeWidth: 3 } : {})} />)}
        </svg>
      )}
    </span>
  );
}

const about = (p: Piece): string => p.type ?? p.group ?? (p.category === null ? 'No category' : EARLIER[p.category] ?? p.category);

function SlotOptions({ occasions }: { occasions: readonly string[] }): React.ReactElement {
  return (
    <>
      <optgroup label="This week">{DAYS.map(([k, label]) => <option key={k} value={`d:${k}`}>{label}</option>)}</optgroup>
      <optgroup label="Occasions">{occasions.map((o) => <option key={o} value={`o:${o}`}>{o}</option>)}</optgroup>
    </>
  );
}

export function ClosetStudio(): React.ReactElement {
  const [pieces, setPieces] = useState<Piece[] | null>(null);
  const [board, setBoard] = useState<ClosetBoard | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [tab, setTab] = useState<Tab>('wardrobe');
  const [group, setGroup] = useState('all');
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [slotPick, setSlotPick] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [onBoard, setOnBoard] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [sorting, setSorting] = useState<Piece | null>(null);
  const [occasion, setOccasion] = useState<string | null>(null);
  const [linked, setLinked] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setHydrated(true); setLinked(new URLSearchParams(window.location.search).get('item')); }, []);

  const load = useCallback(async (): Promise<void> => {
    const [a, b] = await Promise.all([fetch('/api/closet').catch(() => null), fetch('/api/closet/board').catch(() => null)]);
    if (a === null || !a.ok || b === null || !b.ok) { setFailed(true); return; }
    setPieces(((await a.json()) as { items: Piece[] }).items);
    setBoard((await b.json()) as ClosetBoard);
    setFailed(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map((pieces ?? []).map((p) => [p.id, p])), [pieces]);
  const occasions = useMemo(() => [...CANVAS_OCCASIONS, ...(board?.occasions ?? []).filter((o) => !(CANVAS_OCCASIONS as readonly string[]).includes(o))], [board]);
  const planned = useMemo(() => {
    const out = new Map<string, Piece[]>();
    for (const p of board?.plan ?? []) {
      const piece = byId.get(p.itemId);
      if (piece !== undefined) out.set(p.slot, [...(out.get(p.slot) ?? []), piece]);
    }
    return out;
  }, [board, byId]);

  /** One write: says what went wrong, and reads both lists again. True when the API accepted it. */
  const write = async (url: string, method: string, body?: unknown): Promise<boolean> => {
    setError(null);
    const r = await fetch(url, { method, ...(body === undefined ? {} : { headers: JSON_HEAD, body: JSON.stringify(body) }) }).catch(() => null);
    if (r === null || !r.ok) {
      const why = r === null ? null : ((await r.json().catch(() => ({}))) as { error?: string }).error;
      setError(why ?? 'Not saved. Check the connection and try again.');
      return false;
    }
    await load();
    return true;
  };

  const toggle = (id: string): void => setSelected((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const push = async (slot: string, ids: readonly string[]): Promise<boolean> => {
    const ok = await write('/api/closet/plan', 'POST', { slot, itemIds: ids });
    if (ok) setSaid(`${ids.length} piece${ids.length === 1 ? '' : 's'} on ${slotLabel(slot)}`);
    return ok;
  };

  const openBoard = (slot: string, ids: readonly string[]): void => {
    const chosen = ids.map((id) => byId.get(id)).filter((p): p is Piece => p !== undefined);
    setDraft({ lookId: null, name: slot === '' ? 'New look' : `${slotLabel(slot)} look`, slot, notes: '', tags: [], items: firstPlaces(chosen) });
    setOnBoard(null);
  };
  const openLook = (l: Look): void => {
    setDraft({ lookId: l.id, name: l.name, slot: l.slot ?? '', notes: l.notes ?? '', tags: [...l.tags], items: l.items.map((i) => ({ ...i })) });
    setOnBoard(null);
  };

  const change = (patch: Partial<Draft>): void => setDraft((d) => (d === null ? d : { ...d, ...patch }));
  const place = (id: string, patch: Partial<Place>): void =>
    setDraft((d) => (d === null ? d : { ...d, items: d.items.map((i) => (i.itemId === id ? { ...i, ...patch } : i)) }));
  const top = (items: readonly Place[]): number => items.reduce((z, i) => Math.max(z, i.z), 0);

  const drag = (e: React.PointerEvent<HTMLDivElement>, at: Place): void => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const sx = e.clientX; const sy = e.clientY;
    setOnBoard(at.itemId);
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void => {
      const box = canvasRef.current?.getBoundingClientRect();
      if (box === undefined) return;
      place(at.itemId, {
        x: Math.round(Math.max(0, Math.min(box.width - 70, at.x + ev.clientX - sx))),
        y: Math.round(Math.max(0, Math.min(box.height - 70, at.y + ev.clientY - sy))),
      });
    };
    const up = (): void => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  const save = async (): Promise<void> => {
    if (draft === null) return;
    if (draft.items.length === 0) { setError('Add at least one garment first.'); return; }
    const body = {
      name: draft.name.trim() === '' ? 'Untitled look' : draft.name.trim(), slot: draft.slot === '' ? null : draft.slot,
      notes: draft.notes, tags: draft.tags, items: draft.items,
    };
    const ok = await write(draft.lookId === null ? '/api/closet/looks' : `/api/closet/looks/${draft.lookId}`, draft.lookId === null ? 'POST' : 'PATCH', body);
    if (ok) { setSaid(`Saved to your Lookbook · ${body.name}`); setDraft(null); setTab('lookbook'); }
  };

  const dropOn = (slot: string) => (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    e.currentTarget.classList.remove('clos-m-over');
    const id = e.dataTransfer.getData('text/plain');
    if (byId.has(id)) void push(slot, selected.has(id) ? [...selected] : [id]);
  };
  const dragPiece = (id: string) => (e: React.DragEvent): void => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'copy'; };

  const all = pieces ?? [];
  const cur = GROUPS.find((g) => g.name === group);
  const shown = all.filter((p) => (group === 'all' || (group === 'earlier' ? p.group === null : p.group === group))
    && (type === 'all' || p.type === type)
    && (query.trim() === '' || `${p.title} ${p.brand ?? ''} ${p.type ?? ''} ${p.group ?? ''} ${p.occasions.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())));
  const earlier = all.filter((p) => p.group === null).length;

  const tabs: readonly (readonly [Tab, string, number])[] = [
    ['wardrobe', 'Wardrobe', all.length], ['canvas', 'Work canvas', planned.size], ['lookbook', 'Lookbook', board?.looks.length ?? 0],
  ];
  const head = (title: string, line: string): React.ReactElement => (
    <div className="clos-hd">
      <div><small>MY LIBRARY · CLOSET</small><h1>{title}</h1><p>{line}</p></div>
      <div className="clos-tabs">
        {tabs.map(([k, label, n]) => (
          <button key={k} type="button" className={tab === k ? 'clos-m-on' : ''} aria-pressed={tab === k} data-testid={`closet-tab-${k}`}
            onClick={() => setTab(k)}>{label}<em>{n}</em></button>
        ))}
      </div>
      <button type="button" className="clos-btn" data-testid="closet-add" disabled={!hydrated} onClick={() => setAdding(true)}>+ Add garment</button>
    </div>
  );
  const exportCsv = (): void => downloadCsv('closet.csv', ['Name', 'Category', 'Type', 'Brand', 'Year', 'Occasions', 'Added by', 'Added on'],
    shown.map((p) => [p.title, p.group ?? about(p), p.type, p.brand, p.year, p.occasions.join('; '), p.createdBy, p.createdAt]));

  const wardrobe = (): React.ReactElement => (
    <>
      {head('My Closet', 'Everything you own, sorted by the same garment categories as Design Studio.')}
      <div className="clos-w">
        <aside className="clos-rail">
          {[{ name: 'all', label: 'All garments', colour: ALL_COLOUR, n: all.length },
            ...GROUPS.map((g) => ({ name: g.name as string, label: g.name as string, colour: g.colour as string, n: all.filter((p) => p.group === g.name).length })),
            ...(earlier === 0 ? [] : [{ name: 'earlier', label: 'No category yet', colour: NO_COLOUR, n: earlier }])].map((g) => (
            <button key={g.name} type="button" className={group === g.name ? 'clos-m-on' : ''} aria-pressed={group === g.name} data-group={g.name}
              onClick={() => { setGroup(g.name); setType('all'); }}>
              <i style={{ '--c': g.colour } as React.CSSProperties} />{g.label}<em>{g.n}</em>
            </button>
          ))}
        </aside>
        <div>
          <div className="clos-tb">
            <label className="clos-s"><input type="search" value={query} aria-label="Search garments" data-testid="closet-search"
              placeholder="Search garments, types, occasions…" onChange={(e) => setQuery(e.target.value)} /></label>
            <span className="clos-hint" data-testid="closet-count">
              {pieces === null ? '' : shown.length === all.length ? `${all.length} garment${all.length === 1 ? '' : 's'}` : `${shown.length} of ${all.length} garments`}
            </span>
            {shown.length === 0 ? null : <button type="button" className="clos-btn clos-m-g clos-m-sm" data-testid="closet-export" onClick={exportCsv}>Export CSV</button>}
          </div>
          {cur === undefined ? null : (
            <div className="clos-ty">
              <button type="button" className={type === 'all' ? 'clos-m-on' : ''} aria-pressed={type === 'all'} onClick={() => setType('all')}>All {cur.name}</button>
              {cur.types.filter((t) => all.some((p) => p.group === cur.name && p.type === t)).map((t) => (
                <button key={t} type="button" className={type === t ? 'clos-m-on' : ''} aria-pressed={type === t} onClick={() => setType(t)}>{t}</button>
              ))}
            </div>
          )}
          {pieces !== null && shown.length === 0 ? (
            <div className="clos-empty"><b>No garments here yet</b><p>Add a garment to start this part of your closet.</p></div>
          ) : (
            <div className="clos-grid">
              {shown.map((p) => {
                const on = selected.has(p.id);
                return (
                  <article key={p.id} className={`clos-g${on ? ' clos-m-sel' : ''}${linked === p.id ? ' clos-m-linked' : ''}`} draggable onDragStart={dragPiece(p.id)}
                    data-testid="closet-item" data-item={p.id}>
                    <button type="button" className="clos-ck" aria-pressed={on} aria-label={`Select ${p.title}`} onClick={() => toggle(p.id)}>{on ? '✓' : ''}</button>
                    <Art piece={p} />
                    <div className="clos-gm">
                      <b title={p.title}>{p.title}</b>
                      <span data-testid="closet-badge">{about(p)}</span>
                      <div>{p.occasions.slice(0, 2).map((o) => <i key={o}>{o}</i>)}</div>
                    </div>
                    <div className="clos-g__foot">
                      <span>{[p.brand, p.year, p.createdAt === null ? p.createdBy : addedBy(p.createdBy, p.createdAt)].filter((x) => x !== null).join(' · ')}</span>
                      <button type="button" className="button button--ghost button--small" aria-label={`${p.group === null ? 'Set' : 'Change'} the category of ${p.title}`}
                        data-testid="closet-category" onClick={() => setSorting(p)}>{p.group === null ? 'Set category' : 'Category'}</button>
                      <ConfirmAction label="Remove" confirmLabel="Remove piece" consequence={`Remove “${p.title}” from your closet? It also leaves the canvas and any saved look. It cannot be undone.`}
                        onConfirm={() => { setSelected((s) => { const n = new Set(s); n.delete(p.id); return n; }); void write(`/api/closet/${p.id}`, 'DELETE'); }}
                        testid={`closet-delete-${p.id}`} className="button button--ghost button--small" />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {selected.size === 0 ? null : (
        <div className="clos-bar clos-m-show" data-testid="closet-bar">
          <b>{selected.size} selected</b>
          <div className="clos-bt">{[...selected].slice(0, 6).map((id) => { const p = byId.get(id); return p === undefined ? null : <Art key={id} piece={p} size="xs" />; })}</div>
          <label>Push to
            <select value={slotPick} data-testid="closet-slot" onChange={(e) => setSlotPick(e.target.value)}>
              <option value="">Choose a day or occasion</option><SlotOptions occasions={occasions} />
            </select>
          </label>
          <button type="button" className="clos-btn" data-testid="closet-push" onClick={() => {
            if (slotPick === '') { setError('Choose a day or an occasion first.'); return; }
            void push(slotPick, [...selected]).then((ok) => { if (ok) { setSelected(new Set()); setTab('canvas'); } });
          }}>Push to canvas</button>
          <button type="button" className="clos-btn clos-m-gold" data-testid="closet-open" onClick={() => { openBoard(slotPick, [...selected]); setSelected(new Set()); }}>Open in workspace →</button>
          <button type="button" className="clos-btn clos-m-g" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}
    </>
  );

  const slotCard = (slot: string): React.ReactElement => {
    const on = planned.get(slot) ?? [];
    const looks = (board?.looks ?? []).filter((l) => l.slot === slot).length;
    return (
      <div key={slot} className={`clos-sl${on.length > 0 ? ' clos-m-has' : ''}`} data-testid="closet-slot-card" data-slot={slot}
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('clos-m-over'); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.classList.remove('clos-m-over'); }}
        onDrop={dropOn(slot)}>
        <div className="clos-sh"><b>{slotLabel(slot)}</b>{looks === 0 ? null : <span className="clos-lk">{looks} look{looks > 1 ? 's' : ''}</span>}</div>
        <div className="clos-sc">
          {on.length === 0 ? <span className="clos-drop">Drop garments here</span> : on.map((p) => (
            <span key={p.id} className="clos-chip" title={p.title} data-item={p.id}>
              <Art piece={p} size="xs" />
              <button type="button" aria-label={`Remove ${p.title} from ${slotLabel(slot)}`}
                onClick={() => { void write(`/api/closet/plan?${new URLSearchParams({ slot, itemId: p.id }).toString()}`, 'DELETE'); }}>✕</button>
            </span>
          ))}
        </div>
        <div className="clos-sf">
          <button type="button" disabled={selected.size === 0} onClick={() => { void push(slot, [...selected]).then((ok) => { if (ok) setSelected(new Set()); }); }}>
            + {selected.size === 0 ? 'Selected' : `${selected.size} selected`}
          </button>
          <button type="button" className="clos-m-go" disabled={on.length === 0} onClick={() => openBoard(slot, on.map((p) => p.id))}>Open workspace →</button>
        </div>
      </div>
    );
  };

  const canvas = (): React.ReactElement => (
    <>
      {head('Work canvas', 'Select garments, drag them onto a day or an occasion, then open that slot to compose the look.')}
      <div className="clos-cv">
        <aside className="clos-tray">
          <h4>Your garments <em>{selected.size} selected</em></h4>
          <p>Click to select, or drag onto a slot.</p>
          <div className="clos-tg">
            {all.map((p) => (
              <button key={p.id} type="button" className={selected.has(p.id) ? 'clos-m-sel' : ''} aria-pressed={selected.has(p.id)} draggable onDragStart={dragPiece(p.id)}
                title={p.title} onClick={() => toggle(p.id)}><Art piece={p} size="sm" /><span>{p.title}</span></button>
            ))}
          </div>
        </aside>
        <div className="clos-slots">
          <h4>This week</h4>
          <div className="clos-wk">{DAYS.map(([k]) => slotCard(`d:${k}`))}</div>
          <div className="clos-oh"><h4>Occasions</h4><button type="button" className="clos-btn clos-m-g clos-m-sm" data-testid="closet-occasion-add" onClick={() => setOccasion('')}>+ Add occasion</button></div>
          {occasion === null ? null : (
            <form className="clos-tb" onSubmit={(e) => {
              e.preventDefault();
              const name = occasion.trim();
              if (name === '') { setError('Name the occasion.'); return; }
              if (occasions.some((o) => o.toLowerCase() === name.toLowerCase())) { setError('That occasion already exists.'); return; }
              void write('/api/closet/occasions', 'POST', { name }).then((ok) => { if (ok) setOccasion(null); });
            }}>
              <label className="clos-s"><input value={occasion} maxLength={40} aria-label="Occasion name" placeholder="e.g. Reception" data-testid="closet-occasion-name"
                onChange={(e) => setOccasion(e.target.value)} /></label>
              <button type="submit" className="clos-btn clos-m-sm">Add</button>
              <button type="button" className="clos-btn clos-m-g clos-m-sm" onClick={() => setOccasion(null)}>Cancel</button>
            </form>
          )}
          <div className="clos-oc">{occasions.map((o) => slotCard(`o:${o}`))}</div>
        </div>
      </div>
    </>
  );

  const workspace = (d: Draft): React.ReactElement => {
    const placed = d.items.map((i) => ({ at: i, piece: byId.get(i.itemId) })).filter((x): x is { at: Place; piece: Piece } => x.piece !== undefined);
    const rest = all.filter((p) => !d.items.some((i) => i.itemId === p.id));
    const list = (extra: boolean, label: string, none: string): React.ReactElement => {
      const rows = placed.filter((x) => isAccessory(x.piece) === extra);
      return (
        <>
          <h4>{label} <em>{rows.length}</em></h4>
          {rows.length === 0 ? <p className="clos-mut">{none}</p> : rows.map(({ piece }) => (
            <div key={piece.id} className="clos-li" data-item={piece.id}>
              <Art piece={piece} size="xs" />
              <span><b>{piece.title}</b><small>{about(piece)}</small></span>
              <button type="button" aria-label={`Remove ${piece.title}`} onClick={() => change({ items: d.items.filter((i) => i.itemId !== piece.id) })}>✕</button>
            </div>
          ))}
        </>
      );
    };
    const sized = d.items.find((i) => i.itemId === onBoard);
    const resize = (by: number): void => { if (sized !== undefined) place(sized.itemId, { scale: Math.max(40, Math.min(220, sized.scale + by)) }); };
    return (
      <>
        <div className="clos-bc"><button type="button" data-testid="closet-back" onClick={() => { setDraft(null); setError(null); }}>← Closet</button>
          <span>/ Look workspace{d.slot === '' ? '' : ` / ${slotLabel(d.slot)}`}</span></div>
        <div className="clos-ws" data-testid="closet-workspace">
          <aside className="clos-wl">
            {list(false, 'Outfit', 'No garments yet.')}
            {list(true, 'Accessories', 'Jewellery, footwear and stoles sit here, apart from the outfit.')}
            <h4>Add from closet</h4>
            <div className="clos-more">
              {rest.length === 0 ? <p className="clos-mut">Everything is on the board.</p> : rest.map((p) => (
                <button key={p.id} type="button" title={`Add ${p.title}`} onClick={() => {
                  const n = d.items.length;
                  const extra = isAccessory(p);
                  change({ items: [...d.items, { itemId: p.id, x: extra ? 330 : 90 + (n % 3) * 120, y: extra ? 60 + (n % 3) * 110 : 60 + (n % 2) * 150, scale: extra ? 80 : 110, z: top(d.items) + 1 }] });
                }}><Art piece={p} size="xs" /><span>{p.title}</span></button>
              ))}
            </div>
          </aside>
          <div className="clos-board">
            <div className="clos-bh">
              <b>Board</b><span>Drag pieces to arrange. Click one to resize.</span>
              {sized === undefined ? null : (
                <div className="clos-sz">
                  <button type="button" aria-label="Smaller" onClick={() => resize(-15)}>−</button>
                  <button type="button" aria-label="Larger" onClick={() => resize(15)}>+</button>
                  <button type="button" onClick={() => place(sized.itemId, { z: top(d.items) + 1 })}>Bring forward</button>
                </div>
              )}
            </div>
            <div className="clos-cvs" ref={canvasRef}>
              {placed.map(({ at, piece }) => (
                <div key={piece.id} className={`clos-it${onBoard === piece.id ? ' clos-m-on' : ''}`} data-testid="closet-board-piece" data-item={piece.id}
                  style={{ left: `min(${at.x}px, calc(100% - 100px))`, top: at.y, zIndex: at.z, '--s': at.scale / 100 } as React.CSSProperties} onPointerDown={(e) => drag(e, at)}>
                  <Art piece={piece} size="lg" /><em>{piece.title}</em>
                </div>
              ))}
              {placed.length === 0 ? <div className="clos-empty clos-m-in"><b>Empty board</b><p>Add garments from the left.</p></div> : null}
            </div>
          </div>
          <aside className="clos-wr">
            <h4>Look details</h4>
            <label>Name<input value={d.name} maxLength={120} data-testid="closet-look-name" onChange={(e) => change({ name: e.target.value })} /></label>
            <label>Day or occasion
              <select value={d.slot} data-testid="closet-look-slot" onChange={(e) => change({ slot: e.target.value })}>
                <option value="">Unplanned</option><SlotOptions occasions={occasions} />
              </select>
            </label>
            <label>Mood</label>
            <div className="clos-md">
              {MOODS.map((m) => (
                <button key={m} type="button" className={d.tags.includes(m) ? 'clos-m-on' : ''} aria-pressed={d.tags.includes(m)}
                  onClick={() => change({ tags: d.tags.includes(m) ? d.tags.filter((t) => t !== m) : [...d.tags, m] })}>{m}</button>
              ))}
            </div>
            <label>Notes<textarea rows={4} maxLength={2000} value={d.notes} data-testid="closet-look-notes" placeholder="Fabric, fit, character, scene…"
              onChange={(e) => change({ notes: e.target.value })} /></label>
            <button type="button" className="clos-btn clos-m-full" data-testid="closet-look-save" onClick={() => { void save(); }}>Save to Lookbook</button>
          </aside>
        </div>
      </>
    );
  };

  const lookbook = (): React.ReactElement => (
    <>
      {head('Lookbook', 'Every look you save is kept here. Open one to keep refining it.')}
      {(board?.looks.length ?? 0) === 0 ? (
        <div className="clos-empty"><b>No looks yet</b><p>Select garments in your Wardrobe and open them in a workspace to compose your first look.</p></div>
      ) : (
        <div className="clos-lb">
          {(board?.looks ?? []).map((l) => (
            <article key={l.id} className="clos-lc" data-testid="closet-look" data-look={l.id}>
              <div className="clos-sn">
                {l.items.map((i) => { const p = byId.get(i.itemId); return p === undefined ? null : (
                  <span key={i.itemId} style={{ left: `min(${i.x / 4.6}%, calc(100% - 66px))`, top: `min(${i.y / 3.4}%, calc(100% - 66px))`, zIndex: i.z, '--s': i.scale / 100 } as React.CSSProperties}><Art piece={p} size="mini" /></span>
                ); })}
              </div>
              <div className="clos-lm">
                <b>{l.name}</b>
                <span>{l.slot === null ? 'Unplanned' : slotLabel(l.slot)} · {l.items.length} piece{l.items.length === 1 ? '' : 's'}</span>
                <div>{l.tags.map((t) => <i key={t}>{t}</i>)}</div>
              </div>
              <div className="clos-la">
                <button type="button" onClick={() => openLook(l)}>Open</button>
                <ConfirmAction label="Delete" confirmLabel="Delete look" consequence={`Delete the look “${l.name}”? Its garments stay in your closet. It cannot be undone.`}
                  onConfirm={() => { void write(`/api/closet/looks/${l.id}`, 'DELETE'); }} testid={`closet-look-delete-${l.id}`} className="button button--ghost button--small" />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );

  return (
    <section className="clos" data-testid="closet" data-hydrated={hydrated ? 'true' : 'false'}>
      {failed ? <p className="tprof__error" role="alert">The closet could not be read. That is a failed request, not an empty closet.</p> : null}
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
      <p className="visually-hidden" role="status">{said}</p>
      {draft !== null ? workspace(draft) : tab === 'canvas' ? canvas() : tab === 'lookbook' ? lookbook() : wardrobe()}
      {adding ? <AddGarment onClose={() => setAdding(false)} onSaved={async () => { setAdding(false); setGroup('all'); setType('all'); setQuery(''); setTab('wardrobe'); setDraft(null); await load(); }} /> : null}
      {sorting === null ? null : <SetCategory piece={sorting} onClose={() => setSorting(null)}
        onSave={(patch) => { void write(`/api/closet/${sorting.id}`, 'PATCH', patch).then((ok) => { if (ok) setSaid(`${sorting.title} is in ${patch.group}`); setSorting(null); }); }} />}
    </section>
  );
}

/** A kept piece's category and type: pieces from before these categories have none until it is set here. */
function SetCategory({ piece, onClose, onSave }: { piece: Piece; onClose: () => void; onSave: (patch: { group: string; type: string }) => void }): React.ReactElement {
  const [group, setGroup] = useState<string>(piece.group ?? GROUPS[0].name);
  const types: readonly string[] = GROUPS.find((g) => g.name === group)?.types ?? [];
  const [type, setType] = useState<string>(piece.type ?? types[0] ?? '');
  return (
    <div className="clos-dlg">
      <form className="clos-dlg__box" role="dialog" aria-modal="true" aria-label={`Category of ${piece.title}`} onSubmit={(e) => { e.preventDefault(); onSave({ group, type }); }}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <h2>{piece.title}</h2>
        <p className="clos-mut">{piece.group === null ? `Now: ${about(piece)}. Choose where it belongs in your closet.` : `Now: ${piece.group}, ${about(piece)}.`}</p>
        <div className="clos-ff"><div className="clos-r2">
          <label>Category<select value={group} autoFocus data-testid="closet-set-group" onChange={(e) => {
            setGroup(e.target.value);
            setType(GROUPS.find((g) => g.name === e.target.value)?.types[0] ?? '');
          }}>{GROUPS.map((g) => <option key={g.name}>{g.name}</option>)}</select></label>
          <label>Type<select value={type} data-testid="closet-set-type" onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div></div>
        <div className="clos-dlg__acts">
          <button type="button" className="clos-btn clos-m-g" onClick={onClose}>Cancel</button>
          <button type="submit" className="clos-btn" data-testid="closet-set-save">Save category</button>
        </div>
      </form>
    </div>
  );
}

function AddGarment({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }): React.ReactElement {
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState('');
  const [year, setYear] = useState('');
  const [group, setGroup] = useState<string>(GROUPS[0].name);
  const [type, setType] = useState<string>(GROUPS[0].types[0]);
  const [colour, setColour] = useState<string>(PICKER_COLOUR);
  const [detected, setDetected] = useState(false);
  const [occasions, setOccasions] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const types: readonly string[] = GROUPS.find((g) => g.name === group)?.types ?? [];

  /* The photo's preview, and its average colour picked up from a small copy of it. */
  useEffect(() => {
    if (file === null) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    const image = new Image();
    image.onload = () => {
      const c = document.createElement('canvas');
      c.width = 24; c.height = 24;
      const ctx = c.getContext('2d');
      if (ctx === null) return;
      ctx.drawImage(image, 0, 0, 24, 24);
      const found = averageColour(ctx.getImageData(0, 0, 24, 24).data);
      if (found !== null) { setColour(found); setDetected(true); }
    };
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (title.trim() === '') { setError('Give the garment a name.'); return; }
    if (year.trim() !== '' && !Number.isInteger(Number(year))) { setError('Year must be a whole number.'); return; }
    const payload: Record<string, unknown> = { title: title.trim(), group, type, colour, occasions };
    if (brand.trim() !== '') payload['brand'] = brand.trim();
    if (year.trim() !== '') payload['year'] = Number(year);
    setBusy(true);
    try {
      if (file !== null) {
        const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(up.error); return; }
        payload['sha256'] = up.sha256;
        payload['mediaType'] = up.mediaType;
      }
      const r = await fetch('/api/closet', { method: 'POST', headers: JSON_HEAD, body: JSON.stringify(payload) });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'The garment was not saved.'); return; }
      await onSaved();
    } catch {
      setError('The request could not be sent. Nothing was saved — check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="clos-dlg">
      <form className="clos-dlg__box" role="dialog" aria-modal="true" aria-label="Add a garment" onSubmit={(e) => { void submit(e); }}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <h2>Add a garment</h2>
        <p className="clos-mut">Add a photo and the colour is picked up for you.</p>
        <div className="clos-af">
          <label className="clos-up">
            <input type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <span>{preview === null ? <><b>Add a photo</b><small>optional</small></> : <img src={preview} alt="" />}</span>
          </label>
          <div className="clos-ff">
            <label>Name<input value={title} maxLength={120} autoFocus placeholder="e.g. Teal velvet sherwani" data-testid="closet-field-title" onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="clos-r2">
              <label>Category<select value={group} data-testid="closet-field-group" onChange={(e) => {
                setGroup(e.target.value);
                setType(GROUPS.find((g) => g.name === e.target.value)?.types[0] ?? '');
              }}>{GROUPS.map((g) => <option key={g.name}>{g.name}</option>)}</select></label>
              <label>Type<select value={type} data-testid="closet-field-type" onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
            </div>
            <div className="clos-r2">
              <label>Brand (optional)<input value={brand} maxLength={120} data-testid="closet-field-brand" onChange={(e) => setBrand(e.target.value)} /></label>
              <label>Year (optional)<input value={year} inputMode="numeric" maxLength={4} onChange={(e) => setYear(e.target.value)} /></label>
            </div>
            <label>Colour<span className="clos-col"><input type="color" value={colour} onChange={(e) => { setColour(e.target.value); setDetected(false); }} />
              <em>{colour}{detected ? ' · detected' : ''}</em></span></label>
            <label>Occasions</label>
            <div className="clos-md">
              {PIECE_OCCASIONS.map((o) => (
                <button key={o} type="button" className={occasions.includes(o) ? 'clos-m-on' : ''} aria-pressed={occasions.includes(o)}
                  onClick={() => setOccasions((all) => (all.includes(o) ? all.filter((x) => x !== o) : [...all, o]))}>{o}</button>
              ))}
            </div>
          </div>
        </div>
        {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
        <div className="clos-dlg__acts">
          <button type="button" className="clos-btn clos-m-g" onClick={onClose}>Cancel</button>
          <button type="submit" className="clos-btn" data-testid="closet-save" disabled={busy}>Add to closet</button>
        </div>
      </form>
    </div>
  );
}
