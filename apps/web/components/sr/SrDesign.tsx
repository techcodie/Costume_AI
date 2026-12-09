'use client';

/**
 * THE TEACHER'S DESIGN MAPPING (his 4 December Scene Research, its second module: "Design thinking, idea maps and
 * psychology") — his process loop, seven questions, film anatomy, psychology and match table, drawn with his own
 * markup and classes on the production's own scenes.
 *
 * What a designer writes is stored (0163) and every write takes the API's whole answer back, as the rest of Scene
 * Research does: an answer per scene, an activity ticked, a genre segment rewritten. His framework's words are his
 * (lib/design-mapping-content.ts). The design map, his editor of rays, pictures and notes per character and scene,
 * keeps each centre's rays (0184).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  DESIGN_COLOUR, DESIGN_GENRES, DESIGN_LOOPS, DESIGN_MAP_COLOUR, DESIGN_MAP_IDEAS, DESIGN_MAP_LENGTHS, DESIGN_MAP_LIMITS, DESIGN_MAP_MARKERS,
  DESIGN_PSYCHOLOGY, DESIGN_QUESTIONS, DESIGN_RAY_COLOURS, DESIGN_STAGES,
  type DesignSub, type Evidence, type StageKey,
} from '../../lib/design-mapping-content';
import { BEST_NEEDS, bestTestScene, mapCentreView, mapDraft, segmentsOf, type MapCentreView } from '../../lib/design-mapping';
import { barLabel, type DesignMapRay, type MapCentre, type MapMarker, type MapRay, type SceneKey } from '../../lib/scene-research';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';
import { SR_REGIONS, type SrTab } from '../../lib/scene-research-content';
import { useSr } from './SrContext';

const stageOf = (k: StageKey) => DESIGN_STAGES.find((s) => s.k === k);

/** Leaves his Design Mapping for a tab of his Scene Research, as his buttons do. */
type Leave = (tab: SrTab, sceneKey?: SceneKey) => void;

function EvidenceChip({ ev }: { ev: Evidence }): React.ReactElement {
  const tone = ev === 'Strong' ? ' sr-ok' : ev === 'Moderate' ? ' sr-och' : ev === 'Debated' ? ' sr-bad' : ' sr-pri';
  return <span className={`sr-chip${tone}`}>{ev}</span>;
}

/**
 * A field that saves when it is left. What was typed shows until the server answers the save — with the same words,
 * or with his back when it was cleared — and stays if the save fails, so nothing typed is lost to a refusal.
 */
function useDraft(stored: string, key: string): [string, (v: string) => void, () => string | null, () => void] {
  const [local, setLocal] = useState<{ key: string; value: string; sentFrom: string | null } | null>(null);
  useEffect(() => {
    setLocal((l) => {
      if (l === null || l.key !== key) return l;
      if (l.value === stored) return null;
      return l.sentFrom !== null && stored !== l.sentFrom ? null : l;
    });
  }, [stored, key]);
  const value = local !== null && local.key === key ? local.value : stored;
  const changed = (): string | null => (local !== null && local.key === key && local.value !== stored ? local.value : null);
  const sent = (): void => { setLocal((l) => (l === null ? l : { ...l, sentFrom: stored })); };
  return [value, (v) => setLocal({ key, value: v, sentFrom: null }), changed, sent];
}

/* ── 01 · design map ─────────────────────────────────────────────────────── */

const keyOf = (c: MapCentre): string => (c.kind === 'character' ? `c:${c.id}` : `s:${c.key}`);
const cut = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const pictureUrl = (sha: string): string => `/api/design-map-image/${sha}`;
const bare = (r: DesignMapRay): MapRay => ({ id: r.id, idea: r.idea, colour: r.colour, marker: r.marker, length: r.length, palette: r.palette, images: r.images, note: r.note });
/** His drawing: 900 × 640, the centre at 450, 320. */
const MW = 900;
const MH = 640;
const MX = 450;
const MY = 320;

/** His markers at the end of a ray (his mark()). */
function Marker({ m, x, y, c, t }: { m: MapMarker; x: number; y: number; c: string; t: number }): React.ReactElement {
  if (m === 'diamond') return <rect x={x - 7} y={y - 7} width={14} height={14} fill={c} transform={`rotate(45 ${x} ${y})`} />;
  if (m === 'square') return <rect x={x - 7} y={y - 7} width={14} height={14} fill={c} />;
  if (m === 'star') {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 === 1 ? 4.5 : 10;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
    });
    return <polygon points={pts.join(' ')} fill={c} />;
  }
  if (m === 'arrow') return <polygon points={`${x + 12},${y} ${x - 6},${y - 8} ${x - 6},${y + 8}`} fill={c} transform={`rotate(${(t * 180) / Math.PI} ${x} ${y})`} />;
  return <circle cx={x} cy={y} r={7} fill={c} />;
}

/** His map (his dmSvg): each idea a ray from the centre, its card at the end with its colours and pictures. */
function MapDrawing({ rays, sel, view, stored, onSel }: {
  rays: MapRay[]; sel: string | null; view: MapCentreView; stored: ReadonlySet<string>; onSel: (id: string) => void;
}): React.ReactElement {
  const n = rays.length;
  const centreColour = view.colour ?? DESIGN_COLOUR.unset;
  return (
    <svg viewBox={`0 0 ${MW} ${MH}`} style={{ width: '100%', background: DESIGN_COLOUR.white, borderRadius: 10, display: 'block' }} data-testid="dm-map-svg">
      <defs>
        <radialGradient id="dm-cg"><stop offset="0" stopColor={DESIGN_MAP_COLOUR.centreIn} /><stop offset="1" stopColor={DESIGN_MAP_COLOUR.centreOut} /></radialGradient>
      </defs>
      <circle cx={MX} cy={MY} r={320} fill="none" stroke={DESIGN_MAP_COLOUR.ring} strokeDasharray="3 7" />
      <circle cx={MX} cy={MY} r={196} fill="none" stroke={DESIGN_MAP_COLOUR.ring} strokeDasharray="3 7" />
      {rays.map((r, i) => {
        const t = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        const cos = Math.cos(t);
        const sin = Math.sin(t);
        const L = 130 + r.length * 52;
        const ex = MX + L * cos;
        const ey = MY + L * sin * 0.98;
        const on = r.id === sel;
        // His card is 170 wide with 13px words; the map sits beside the editor here, so it is drawn smaller than in his
        // full-width page, and the words are a size up to stay readable.
        const cw = 184;
        const ch = 32 + (r.palette.length > 0 ? 22 : 0) + (r.images.length > 0 ? 42 : 0);
        const bx = Math.max(6, Math.min(MW - cw - 6, ex - cw / 2 + (Math.abs(sin) <= 0.3 ? (cos > 0 ? cw / 2 + 16 : -cw / 2 - 16) : 0)));
        const by = Math.max(6, Math.min(MH - ch - 6, ey + (sin > 0.3 ? 14 : sin < -0.3 ? -ch - 14 : -ch / 2)));
        return (
          <g key={r.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`Edit the idea ${r.idea}`} data-testid="dm-ray" data-ray={r.id}
            style={{ cursor: 'pointer' }} onClick={() => onSel(r.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSel(r.id); } }}>
            {/* A wide, unpainted twin of the line, so the ray answers a click near it and not only on its 3px. */}
            <line x1={MX + 112 * cos} y1={MY + 112 * sin} x2={ex} y2={ey} stroke="transparent" strokeWidth={18} pointerEvents="stroke" />
            <line x1={MX + 112 * cos} y1={MY + 112 * sin} x2={ex} y2={ey} stroke={r.colour} strokeWidth={on ? 5 : 3} opacity={on ? 1 : 0.8} />
            <Marker m={r.marker} x={ex} y={ey} c={r.colour} t={t} />
            <g transform={`translate(${bx},${by})`} data-part="card">
              <rect width={cw} height={ch} rx={10} fill={DESIGN_COLOUR.white} stroke={on ? DESIGN_COLOUR.ink : r.colour} strokeWidth={on ? 3 : 1.6} />
              <text x={cw / 2} y={22} textAnchor="middle" style={{ font: '600 16px Inter', fill: DESIGN_COLOUR.ink }}>{cut(r.idea, 20)}</text>
              {/* A ray's colours are an ordered list of values with no identity of their own; the place is the key. */}
              {r.palette.slice(0, 8).map((c, j) => <rect key={j} x={12 + j * 18} y={32} width={16} height={16} rx={3} fill={c} stroke={DESIGN_MAP_COLOUR.swatchEdge} />)}
              {/* A picture is served once a stored ray shows it; until its save lands it is a blank frame, not a broken one. */}
              {r.images.slice(0, 3).map((im, j) => (stored.has(im.sha256)
                ? <image key={im.sha256} href={pictureUrl(im.sha256)} x={12 + j * 50} y={r.palette.length > 0 ? 54 : 34} width={44} height={36} preserveAspectRatio="xMidYMid slice" />
                : <rect key={im.sha256} x={12 + j * 50} y={r.palette.length > 0 ? 54 : 34} width={44} height={36} rx={4} fill={DESIGN_COLOUR.unset} />))}
            </g>
          </g>
        );
      })}
      <circle cx={MX} cy={MY} r={88} fill="url(#dm-cg)" stroke={centreColour} strokeWidth={6} />
      {view.ring.map((c, i, a) => {
        const t = -Math.PI / 2 + (i * 2 * Math.PI) / a.length;
        return <circle key={i} cx={MX + 96 * Math.cos(t)} cy={MY + 96 * Math.sin(t)} r={9} fill={c} stroke={DESIGN_COLOUR.white} strokeWidth={2.5} />;
      })}
      {view.skin !== null || view.sub.startsWith('On screen')
        ? <><circle cx={MX} cy={MY - 30} r={16} fill={view.skin ?? DESIGN_COLOUR.unset} /><rect x={MX - 26} y={MY - 8} width={52} height={44} rx={14} fill={centreColour} /></>
        : <rect x={MX - 30} y={MY - 34} width={60} height={40} rx={8} fill={centreColour} />}
      <text x={MX} y={MY + 58} textAnchor="middle" style={{ font: '600 18px Antonio', letterSpacing: '.06em', fill: DESIGN_COLOUR.ink }} data-testid="dm-map-centre">{cut(view.name, 20)}</text>
      <text x={MX} y={MY + 76} textAnchor="middle" style={{ font: "500 12px 'JetBrains Mono'", fill: DESIGN_MAP_COLOUR.sub }}>{cut(view.sub, 22)}</text>
    </svg>
  );
}

/**
 * His design map: a centre (a character, or a scene), and around it one ray per idea, each with its line colour,
 * marker, length, colours, up to three pictures and a note. A centre nobody has mapped shows his starting rays, filled
 * from what this production has and marked as a draft; the first change saves it. Every change saves the centre's
 * whole list (0184) — a list, so an edit made while an earlier one is still on its way carries that one with it.
 */
function DesignMap(): React.ReactElement {
  const { data, scene, readOnly, saveMap, saving } = useSr();
  const first = data.characters[0];
  const [picked, setPicked] = useState<MapCentre>(first === undefined ? { kind: 'scene', key: scene.key } : { kind: 'character', id: first.id });
  const centre: MapCentre = (picked.kind === 'character' ? data.characters.some((c) => c.id === picked.id) : data.scenes.some((s) => s.key === picked.key))
    ? picked : { kind: 'scene', key: scene.key };
  const ck = keyOf(centre);

  // What was changed here and not yet answered for, per centre; 'draft' after a reset, until the next change.
  const [local, setLocal] = useState<ReadonlyMap<string, MapRay[] | 'draft'>>(new Map());
  const localRef = useRef(local);
  const putLocal = (k: string, v: MapRay[] | 'draft'): void => {
    const m = new Map(localRef.current);
    m.set(k, v);
    localRef.current = m;
    setLocal(m);
  };
  // A draft's ids are minted in the browser. Drawn on the server too, the page would show the server's ids while the
  // browser saved under its own, so the map is drawn once the page is running here.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(new Map());
  const [blank, setBlank] = useState(false);
  const [picture, setPicture] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  const dataRef = useRef(data);
  dataRef.current = data;
  // A draft's ids are minted once per centre, so its rays are the same rays from one drawing to the next.
  const draftIds = useRef(new Map<string, string[]>());
  const draftOf = (k: string, c: MapCentre): MapRay[] => {
    const d = mapDraft(c, dataRef.current);
    const ids = [...(draftIds.current.get(k) ?? [])];
    while (ids.length < d.length) ids.push(crypto.randomUUID());
    draftIds.current.set(k, ids);
    return d.map((r, i) => ({ ...r, id: ids[i] ?? '' }));
  };
  const savedOf = (k: string): MapRay[] => dataRef.current.design.map.filter((r) => keyOf(r.centre) === k).map(bare);
  const raysOf = (k: string, c: MapCentre): MapRay[] => {
    const l = localRef.current.get(k);
    if (l === 'draft') return draftOf(k, c);
    if (l !== undefined) return l;
    const s = savedOf(k);
    return s.length > 0 ? s : draftOf(k, c);
  };
  const rays = mounted ? raysOf(ck, centre) : [];
  const l = local.get(ck);
  const isDraft = l === 'draft' || (l === undefined && savedOf(ck).length === 0);

  // Saving: a typed change waits a moment, a click goes at once, and both send the centre's whole list.
  const saveRef = useRef(saveMap);
  saveRef.current = saveMap;
  const pending = useRef<{ centre: MapCentre; rays: MapRay[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback((): void => {
    if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
    const p = pending.current;
    if (p === null) return;
    // The API refuses an idea with no name; it waits here until it has one, rather than failing on every pause.
    if (p.rays.some((r) => r.idea.trim() === '')) { setBlank(true); return; }
    setBlank(false);
    pending.current = null;
    saveRef.current(p.centre, p.rays);
  }, []);
  useEffect(() => flush, [flush]);

  const edit = (k: string, c: MapCentre, change: (rs: MapRay[]) => MapRay[], now: boolean): void => {
    if (readOnly) return;
    if (pending.current !== null && keyOf(pending.current.centre) !== k) flush();
    const next = change(raysOf(k, c));
    putLocal(k, next);
    pending.current = { centre: c, rays: next };
    if (timer.current !== null) clearTimeout(timer.current);
    if (now) flush(); else timer.current = setTimeout(flush, 600);
  };
  const editRay = (id: string, patch: Partial<MapRay>, now: boolean): void => {
    edit(ck, centre, (rs) => rs.map((x) => (x.id === id ? { ...x, ...patch } : x)), now);
  };
  const choose = (c: MapCentre): void => { flush(); setPicked(c); setPicture({ busy: false, error: null }); };

  const selId = selected.get(ck);
  const r = rays.find((x) => x.id === selId) ?? rays[0];
  const select = (id: string): void => { const m = new Map(selected); m.set(ck, id); setSelected(m); };
  const view = mapCentreView(centre, data, scene);
  // The pictures a stored ray shows: the only ones the API will serve, so the only ones drawn.
  const stored = new Set(data.design.map.flatMap((x) => x.images.map((im) => im.sha256)));
  const used = new Set(rays.map((x) => x.idea));

  const add = (idea: string): void => {
    const id = crypto.randomUUID();
    edit(ck, centre, (rs) => [...rs, {
      id, idea, colour: DESIGN_RAY_COLOURS[rs.length % DESIGN_RAY_COLOURS.length] ?? DESIGN_MAP_COLOUR.added,
      marker: DESIGN_MAP_MARKERS[rs.length % DESIGN_MAP_MARKERS.length] ?? 'dot', length: 2 + (rs.length % 2), palette: [], images: [], note: '',
    }], true);
    select(id);
  };
  const addPicture = async (file: File, rayId: string): Promise<void> => {
    const k = ck;
    const c = centre;
    setPicture({ busy: true, error: null });
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
    if ('error' in up) { setPicture({ busy: false, error: up.error }); return; }
    edit(k, c, (rs) => rs.map((x) => (x.id === rayId && x.images.length < DESIGN_MAP_LIMITS.pictures && !x.images.some((im) => im.sha256 === up.sha256)
      ? { ...x, images: [...x.images, { sha256: up.sha256, mediaType: up.mediaType }] } : x)), true);
    setPicture({ busy: false, error: null });
  };

  const scenePicked = centre.kind === 'scene' ? centre.key : '';
  if (!mounted) return <div data-testid="dm-map" data-ready="false"><p className="sr-note">Drawing the map…</p></div>;
  return (
    <div data-testid="dm-map" data-ready="true" data-centre={ck}>
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 12, gap: 8 }}>
        <span className="sr-cap">Centre</span>
        {data.characters.length <= 10
          ? (
            <div className="sr-seg" style={{ flexWrap: 'wrap' }} data-testid="dm-map-characters">
              {data.characters.map((c) => (
                <button key={c.id} type="button" className={ck === `c:${c.id}` ? 'sr-on' : ''} aria-pressed={ck === `c:${c.id}`}
                  data-character={c.id} onClick={() => choose({ kind: 'character', id: c.id })}>{c.name}</button>
              ))}
            </div>
          ) : (
            <select className="sr-in" style={{ width: 'auto' }} aria-label="Character at the centre" data-testid="dm-map-character"
              value={centre.kind === 'character' ? centre.id : ''} onChange={(e) => { if (e.target.value !== '') choose({ kind: 'character', id: e.target.value }); }}>
              <option value="">Pick a character…</option>
              {data.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        <span className="sr-cap">or scene</span>
        <select className="sr-in" style={{ width: 'auto', maxWidth: 320 }} aria-label="Scene at the centre" data-testid="dm-map-scene"
          value={scenePicked} onChange={(e) => { if (e.target.value !== '') choose({ kind: 'scene', key: e.target.value }); }}>
          <option value="">Pick a scene…</option>
          {data.scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button type="button" className="sr-btn sr-s" data-testid="dm-map-current" onClick={() => choose({ kind: 'scene', key: scene.key })}>Use the scene on the left</button>
        <span className="sr-sp" />
        {readOnly || isDraft ? null : (
          <button type="button" className="sr-btn sr-s" data-testid="dm-map-reset"
            onClick={() => { flush(); putLocal(ck, 'draft'); pending.current = null; setBlank(false); saveRef.current(centre, []); }}>Reset this map</button>
        )}
      </div>
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)', gap: 16 }}>
        <div className="sr-card sr-h" style={{ padding: 10 }}>
          <div className="sr-row" style={{ padding: '2px 6px 8px', flexWrap: 'wrap' }}>
            <h3>Design map</h3>
            {isDraft
              ? <span className="sr-chip sr-och" style={{ marginLeft: 8, whiteSpace: 'normal' }} data-testid="dm-map-draft">Draft from this production&apos;s {centre.kind === 'character' ? 'costumes' : 'scene sheet'} — saved on your first change</span>
              : null}
            <span className="sr-sp" />
            <span className="sr-note">{saving ? 'Saving…' : 'Click an idea to edit it. Each ray is one idea.'}</span>
          </div>
          {rays.length === 0
            ? <div className="sr-empty" data-testid="dm-map-empty">No ideas on this map. Add one on the right.</div>
            : <MapDrawing rays={rays} sel={r?.id ?? null} view={view} stored={stored} onSel={select} />}
        </div>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {readOnly ? null : (
            <div className="sr-card">
              <div className="sr-cap" style={{ marginBottom: 6 }}>Add an idea (a new ray)</div>
              {rays.length >= DESIGN_MAP_LIMITS.rays
                ? <p className="sr-note" style={{ margin: 0 }}>A map holds {DESIGN_MAP_LIMITS.rays} ideas. Delete one to add another.</p>
                : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }} data-testid="dm-map-add">
                    {DESIGN_MAP_IDEAS.filter((x) => !used.has(x)).map((x) => (
                      <button key={x} type="button" className="sr-chip sr-chipb" onClick={() => add(x)}>+ {x}</button>
                    ))}
                    <button type="button" className="sr-chip sr-chipb sr-on" onClick={() => add('New idea')}>+ Blank idea</button>
                  </div>
                )}
            </div>
          )}
          {r === undefined
            ? <div className="sr-card sr-empty">Add an idea to begin.</div>
            : (
              <div className="sr-card" data-testid="dm-map-editor" data-ray={r.id}>
                <div className="sr-row"><h3>Edit idea</h3><span className="sr-sp" />
                  {readOnly ? null : (
                    <button type="button" className="sr-btn sr-s" data-testid="dm-map-delete"
                      onClick={() => edit(ck, centre, (rs) => rs.filter((x) => x.id !== r.id), true)}>Delete</button>
                  )}
                </div>
                <div className="sr-fld">
                  <label htmlFor="dm-idea">Idea</label>
                  <input id="dm-idea" className="sr-in" value={r.idea} maxLength={DESIGN_MAP_LIMITS.idea} disabled={readOnly} data-testid="dm-map-idea"
                    onChange={(e) => editRay(r.id, { idea: e.target.value }, false)} onBlur={flush} />
                  {blank ? <span className="sr-note" role="status" data-testid="dm-map-blank">Give the idea a name; the map is saved once it has one.</span> : null}
                </div>
                <div className="sr-grid sr-g3">
                  <div className="sr-fld">
                    <label htmlFor="dm-colour">Line colour</label>
                    <input id="dm-colour" type="color" className="sr-in" style={{ padding: 2, height: 34 }} value={r.colour} disabled={readOnly} data-testid="dm-map-colour"
                      onChange={(e) => editRay(r.id, { colour: e.target.value.toLowerCase() }, false)} onBlur={flush} />
                  </div>
                  <div className="sr-fld">
                    <label htmlFor="dm-marker">Marker</label>
                    <select id="dm-marker" className="sr-in" value={r.marker} disabled={readOnly} data-testid="dm-map-marker"
                      onChange={(e) => editRay(r.id, { marker: e.target.value as MapMarker }, true)}>
                      {DESIGN_MAP_MARKERS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="sr-fld">
                    <label id="dm-length">Length</label>
                    <div className="sr-seg" role="group" aria-labelledby="dm-length" style={{ flexWrap: 'nowrap', alignSelf: 'start' }}>
                      {DESIGN_MAP_LENGTHS.map((n) => (
                        <button key={n} type="button" className={r.length === n ? 'sr-on' : ''} aria-pressed={r.length === n} disabled={readOnly}
                          onClick={() => editRay(r.id, { length: n }, true)}>{n}</button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="sr-cap" style={{ margin: '4px 0 6px' }}>Colours</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} data-testid="dm-map-palette">
                  {/* An ordered list of values with no identity of their own: the place is the key, and nothing here is typed into. */}
                  {r.palette.map((c, i) => (
                    <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <input type="color" aria-label={`Colour ${i + 1} of the idea`} value={c} disabled={readOnly} style={{ width: 34, height: 30, padding: 0, border: 0, background: 'none' }}
                        onChange={(e) => editRay(r.id, { palette: r.palette.map((x, j) => (j === i ? e.target.value.toLowerCase() : x)) }, false)} onBlur={flush} />
                      {readOnly ? null : (
                        <button type="button" className="sr-btn sr-s" title="Remove colour" aria-label={`Remove colour ${i + 1}`}
                          onClick={() => editRay(r.id, { palette: r.palette.filter((_, j) => j !== i) }, true)}>×</button>
                      )}
                    </span>
                  ))}
                  {readOnly ? null : (
                    <>
                      {r.palette.length < DESIGN_MAP_LIMITS.colours
                        ? <button type="button" className="sr-btn sr-s sr-p" onClick={() => editRay(r.id, { palette: [...r.palette, DESIGN_MAP_COLOUR.added] }, true)}>+ Colour</button>
                        : null}
                      <button type="button" className="sr-btn sr-s" disabled={view.ring.length === 0}
                        title={view.ring.length === 0 ? 'No costume colours are set for this centre yet' : undefined}
                        onClick={() => editRay(r.id, { palette: view.ring.slice(0, DESIGN_MAP_LIMITS.colours) }, true)}>From looks</button>
                    </>
                  )}
                </div>
                <div className="sr-cap" style={{ margin: '12px 0 6px' }}>Reference images (up to {DESIGN_MAP_LIMITS.pictures})</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} data-testid="dm-map-pictures">
                  {r.images.map((im, i) => (
                    <span key={im.sha256} style={{ position: 'relative' }}>
                      {stored.has(im.sha256)
                        // eslint-disable-next-line @next/next/no-img-element -- a stored picture through our own proxy, not an optimisable asset
                        ? <img src={pictureUrl(im.sha256)} alt={`Reference ${i + 1} for ${r.idea}`} style={{ width: 78, height: 64, objectFit: 'cover', borderRadius: 6, display: 'block' }} />
                        : <span className="sr-note" data-testid="dm-map-picture-saving" style={{ width: 78, height: 64, borderRadius: 6, display: 'grid', placeItems: 'center', background: 'var(--sr-shade2)' }}>Saving…</span>}
                      {readOnly ? null : (
                        <button type="button" className="sr-btn sr-s" aria-label={`Remove reference ${i + 1}`} style={{ position: 'absolute', top: 2, right: 2, padding: '1px 6px' }}
                          onClick={() => editRay(r.id, { images: r.images.filter((x) => x.sha256 !== im.sha256) }, true)}>×</button>
                      )}
                    </span>
                  ))}
                  {readOnly || r.images.length >= DESIGN_MAP_LIMITS.pictures ? null : (
                    <label className="sr-btn sr-s sr-p" style={{ cursor: picture.busy ? 'progress' : 'pointer' }}>
                      {picture.busy ? 'Uploading…' : '+ Add image'}
                      <input type="file" accept={IMAGE_TYPES.join(',')} style={{ display: 'none' }} disabled={picture.busy} data-testid="dm-map-picture"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f !== undefined) void addPicture(f, r.id);
                        }} />
                    </label>
                  )}
                </div>
                {picture.error === null ? null : <p className="sr-note" role="alert" style={{ color: 'var(--sr-bad)', margin: '6px 0 0' }}>{picture.error}</p>}
                <div className="sr-fld" style={{ marginTop: 12 }}>
                  <label htmlFor="dm-note">Notes</label>
                  <textarea id="dm-note" className="sr-in" rows={4} value={r.note} maxLength={DESIGN_MAP_LIMITS.note} disabled={readOnly} data-testid="dm-map-note"
                    onChange={(e) => editRay(r.id, { note: e.target.value }, false)} onBlur={flush} />
                </div>
              </div>
            )}
        </div>
      </div>
      <div className="sr-note" style={{ marginTop: 10 }}>
        {readOnly ? 'This production is archived: its maps can be read, not changed.' : 'Every change is saved for this production, pictures included.'}
      </div>
    </div>
  );
}

/* ── 02 · process loop ───────────────────────────────────────────────────── */

const P = (i: number): number => 115 + 185 * i;
const Y0 = 200;
/** His loop arcs: path, label x, label y. */
const ARCS: Readonly<Record<string, readonly [string, number, number]>> = {
  'tes>emp': [`M${P(4)} ${Y0} C${P(4)} -40 ${P(0)} -40 ${P(0)} ${Y0}`, P(2), 32],
  'emp>def': [`M${P(0) + 30} ${Y0} Q${(P(0) + P(1)) / 2} ${Y0 - 70} ${P(1) - 30} ${Y0}`, (P(0) + P(1)) / 2, Y0 - 48],
  'tes>ide': [`M${P(4) - 20} ${Y0} Q${(P(2) + P(4)) / 2} ${Y0 - 130} ${P(2) + 10} ${Y0}`, (P(2) + P(4)) / 2 + 10, Y0 - 98],
  'pro>ide': [`M${P(3)} ${Y0 + 70} Q${(P(2) + P(3)) / 2} ${Y0 + 135} ${P(2)} ${Y0 + 70}`, (P(2) + P(3)) / 2, Y0 + 128],
  'tes>def': [`M${P(4)} ${Y0 + 70} C${P(4)} ${Y0 + 215} ${P(1)} ${Y0 + 215} ${P(1)} ${Y0 + 70}`, (P(1) + P(4)) / 2, Y0 + 196],
};

function ProcessLoop({ onSub }: { onSub: (s: DesignSub) => void }): React.ReactElement {
  const { data, readOnly, saveActivity } = useSr();
  const [stage, setStage] = useState(0);
  const st = DESIGN_STAGES[stage] ?? DESIGN_STAGES[0];
  const done = new Set(data.design.process);
  if (st === undefined) return <></>;
  return (
    <>
      <div className="sr-card sr-h" data-testid="dm-process">
        <div className="sr-row"><h3>Design thinking loop · for costume</h3><span className="sr-sp" /><span className="sr-note">Click a stage. Dashed lines are the loops back.</span></div>
        <svg viewBox="0 0 960 440" style={{ width: '100%' }} role="img" aria-label="His design thinking loop: five stages and the loops back">
          <defs><marker id="dm-ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M1 1 L9 5 L1 9" fill="none" stroke={DESIGN_COLOUR.arrow} strokeWidth="1.6" /></marker></defs>
          {DESIGN_LOOPS.map(([label, from, to]) => {
            const a = ARCS[`${from}>${to}`];
            if (a === undefined) return null;
            const hi = from === st.k || to === st.k;
            return (
              <g key={`${from}>${to}`}>
                <path d={a[0]} fill="none" stroke={hi ? DESIGN_COLOUR.pri : DESIGN_COLOUR.loopOff} strokeWidth={hi ? 2.4 : 1.6} strokeDasharray="7 6" markerEnd="url(#dm-ah)" />
                <text x={a[1]} y={a[2]} textAnchor="middle" style={{ font: '500 13px Inter', fill: hi ? DESIGN_COLOUR.pri : DESIGN_COLOUR.loopTextOff }}>{label}</text>
              </g>
            );
          })}
          <line x1="0" y1={Y0 + 35} x2="960" y2={Y0 + 35} stroke={DESIGN_COLOUR.ground} strokeDasharray="5 6" />
          {DESIGN_STAGES.map((s, i) => {
            const n = s.acts.filter((_, j) => done.has(`${s.k}${j}`)).length;
            return (
              <g key={s.k} className="sr-node" onClick={() => setStage(i)} style={{ cursor: 'pointer' }} data-testid="dm-stage" data-stage={s.k} data-done={n}>
                <rect x={P(i) - 70} y={Y0} width="140" height="70" rx="14" fill={s.c} stroke={stage === i ? DESIGN_COLOUR.ink : DESIGN_COLOUR.nodeEdge} strokeWidth={stage === i ? 3.4 : 2} />
                <text x={P(i)} y={Y0 + 34} textAnchor="middle" style={{ font: '600 18px Inter', fill: DESIGN_COLOUR.ink }}>{s.n}</text>
                <text x={P(i)} y={Y0 + 54} textAnchor="middle" style={{ font: "500 12px 'JetBrains Mono'", fill: DESIGN_COLOUR.count }}>{n}/{s.acts.length}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="sr-grid sr-g2" style={{ marginTop: 14 }}>
        <div className="sr-card" data-testid="dm-stage-card" data-stage={st.k}>
          <div className="sr-row"><h3>{st.n}</h3><span className="sr-chip sr-och">stage {stage + 1} of 5</span></div>
          <p style={{ font: '500 15px Inter', margin: '8px 0' }}>{st.d}</p>
          <p style={{ fontSize: 13.5, margin: 0 }}><b>In costume.</b> {st.cos}</p>
          <div className="sr-cap" style={{ margin: '12px 0 4px' }}>Checklist</div>
          {st.acts.map((a, j) => {
            const k = `${st.k}${j}`;
            const on = done.has(k);
            return (
              <button key={k} type="button" className="sr-chk sr-hv" disabled={readOnly} onClick={() => saveActivity(k, !on)}
                aria-pressed={on} data-testid="dm-activity" data-activity={k}
                style={{ cursor: readOnly ? 'default' : 'pointer', width: '100%', textAlign: 'left', background: 'none', border: 0, font: 'inherit', color: 'inherit' }}>
                <div className="sr-ic" style={{ background: on ? 'var(--sr-ok)' : DESIGN_COLOUR.tickOff }}>{on ? '✓' : ''}</div><div>{a}</div><span />
              </button>
            );
          })}
        </div>
        <div className="sr-card">
          <h3>Loops that touch this stage</h3>
          <div style={{ marginTop: 8 }}>
            {DESIGN_LOOPS.filter(([, a, b]) => a === st.k || b === st.k).map(([label, a, b]) => (
              <div key={label} className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>↺</div>
                <div><b>{label}</b><div className="sr-note">{stageOf(a)?.n} → {stageOf(b)?.n}</div></div><span /></div>
            ))}
          </div>
          <div className="sr-note" style={{ marginTop: 8 }}>Design thinking is not a straight line. Every test is a chance to go back and learn something new about the people you are designing for.</div>
          <div className="sr-row" style={{ marginTop: 10 }}>
            <button type="button" className="sr-btn sr-s" onClick={() => onSub('map')}>Go to the design map</button>
            <button type="button" className="sr-btn sr-s" onClick={() => onSub('questions')}>Go to the seven questions</button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ── 03 · seven questions ────────────────────────────────────────────────── */

function Answer({ sceneKey, q, i, stored, placeholder }: { sceneKey: string; q: string; i: number; stored: string; placeholder: string }): React.ReactElement {
  const { readOnly, saveAnswer } = useSr();
  const [value, setValue, changed, sent] = useDraft(stored, `${sceneKey}:${q}`);
  return (
    <textarea className="sr-in" rows={2} placeholder={placeholder} value={value} disabled={readOnly}
      aria-label={`Answer ${i + 1}`} data-testid="dm-answer" data-question={q}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => { const v = changed(); if (v !== null) { saveAnswer(sceneKey, q, v.trim() === '' ? null : v); sent(); } }} />
  );
}

function SevenQuestions(): React.ReactElement {
  const { data, scene, go, tab, readOnly, draftAnswers } = useSr();
  const answers = data.design.answers;
  const got = (key: string): number => DESIGN_QUESTIONS.filter(([k]) => (answers[key]?.[k] ?? '').trim() !== '').length;
  const n = got(scene.key);
  return (
    <div data-testid="dm-questions">
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Seven questions before you design · {scene.label}</h3>
          <div className="sr-sub">Answers are kept per scene. Change the scene in the left rail.</div></div>
        <span className="sr-sp" />
        <span className={`sr-chip ${n === 7 ? 'sr-ok' : 'sr-och'}`} data-testid="dm-answered">{n}/7 answered</span>
        <button type="button" className="sr-btn sr-s" disabled={readOnly} onClick={() => draftAnswers(scene.key)} data-testid="dm-draft">Draft empty answers from the scene</button>
      </div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }} data-testid="dm-question-strip">
        {data.scenes.map((s) => {
          const g = got(s.key);
          return (
            <button key={s.key} type="button" onClick={() => go(tab, s.key)} title={`${s.label}: ${g} of 7 answered`}
              style={{ flex: 1, cursor: 'pointer', textAlign: 'center', background: 'none', border: 0, padding: 0, minWidth: 0 }}
              data-testid="dm-question-scene" data-scene={s.key} data-answered={g}>
              <div style={{ height: 8, borderRadius: 4, background: g === 7 ? DESIGN_COLOUR.answered : g > 0 ? DESIGN_COLOUR.started : DESIGN_COLOUR.none, opacity: s.key === scene.key ? 1 : 0.6 }} />
              <div className="sr-mono" style={{ fontSize: 10, color: 'var(--sr-mut)', minHeight: 12 }}>{barLabel(s)}</div>
            </button>
          );
        })}
      </div>
      <div className="sr-qhead"><span /><span>Question</span><span>What it means for the costume</span><span>Your answer for this scene</span></div>
      {DESIGN_QUESTIONS.map(([k, name, motto, ask, means, example], i) => {
        const stored = answers[scene.key]?.[k] ?? '';
        const answered = stored.trim() !== '';
        return (
          <div key={k} className={`sr-qrow${answered ? ' sr-done' : ''}`} style={{ '--sr-qc': DESIGN_RAY_COLOURS[i] } as React.CSSProperties}>
            <div className="sr-qn">{answered ? '✓' : i + 1}</div>
            <div className="sr-qh"><b>{name}</b><span>{motto}</span></div>
            <div className="sr-qm"><div className="sr-qa">{ask}</div><div className="sr-note">{means}</div></div>
            <Answer sceneKey={scene.key} q={k} i={i} stored={stored} placeholder={example} />
          </div>
        );
      })}
    </div>
  );
}

/* ── 04 · film anatomy ───────────────────────────────────────────────────── */

function SegmentField({ genre, segment, field, stored, label, rows }: {
  genre: string; segment: number; field: 'name' | 'note'; stored: string; label: string; rows?: number;
}): React.ReactElement {
  const { readOnly, saveSegment } = useSr();
  const [value, setValue, changed, sent] = useDraft(stored, `${genre}:${segment}:${field}`);
  const save = (): void => { const v = changed(); if (v !== null) { saveSegment(genre, segment, { [field]: v.trim() === '' ? null : v }); sent(); } };
  return (
    <div className="sr-fld"><label>{label}</label>
      {rows === undefined
        ? <input className="sr-in" value={value} disabled={readOnly} onChange={(e) => setValue(e.target.value)} onBlur={save} data-testid={`dm-segment-${field}`} />
        : <textarea className="sr-in" rows={rows} value={value} disabled={readOnly} onChange={(e) => setValue(e.target.value)} onBlur={save} data-testid={`dm-segment-${field}`} />}
    </div>
  );
}

/** His colour field: a picker sends a value at every step of a drag, so the last one is saved once it stops. */
function SegmentColour({ genre, segment, stored }: { genre: string; segment: number; stored: string }): React.ReactElement {
  const { readOnly, saveSegment } = useSr();
  const [value, setValue, , sent] = useDraft(stored, `${genre}:${segment}:colour`);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);
  return (
    <div className="sr-fld"><label>Colour</label>
      <input type="color" className="sr-in" style={{ padding: 2, height: 34 }} value={value} disabled={readOnly} data-testid="dm-segment-colour"
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          if (timer.current !== null) clearTimeout(timer.current);
          timer.current = setTimeout(() => { saveSegment(genre, segment, { colour: v }); sent(); }, 400);
        }} />
    </div>
  );
}

function FilmAnatomy(): React.ReactElement {
  const { data, scene, go, tab, readOnly, saveSegment, costumeIn } = useSr();
  const [gen, setGen] = useState(0);
  const [seg, setSeg] = useState(0);
  const g = DESIGN_GENRES[gen] ?? DESIGN_GENRES[0];
  if (g === undefined) return <></>;
  const segs = segmentsOf(g, data.design.anatomy);
  const cur = Math.min(seg, segs.length - 1);
  const sg = segs[cur];
  const tot = segs.reduce((n, s) => n + s.w, 0);
  if (sg === undefined) return <></>;
  return (
    <div data-testid="dm-anatomy" data-genre={g.n}>
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Costume anatomy of a film</h3>
          <div className="sr-sub">Each genre has a rhythm. Pick one, click a segment, and edit the costume note to match your film.</div></div>
        <span className="sr-sp" />
        <div className="sr-seg" style={{ flexWrap: 'wrap' }} role="group" aria-label="Genre">
          {DESIGN_GENRES.map((x, i) => (
            <button key={x.n} type="button" className={gen === i ? 'sr-on' : ''} aria-pressed={gen === i}
              onClick={() => { setGen(i); setSeg(0); }} data-testid="dm-genre" data-genre={x.n}>{x.n}</button>
          ))}
        </div>
      </div>
      <div className="sr-card sr-h">
        <div className="sr-row"><h3>{g.n}</h3><span className="sr-sp" /><span className="sr-mono">0:00 → {g.m}m</span></div>
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', border: `2px solid ${DESIGN_COLOUR.ink}`, borderRadius: 6, overflow: 'hidden' }}>
            {segs.map((s, i) => (
              <button key={i} type="button" aria-label={s.n} onClick={() => setSeg(i)} data-testid="dm-segment" data-segment={i}
                style={{ flex: s.w, height: 40, backgroundColor: s.c, backgroundImage: DESIGN_COLOUR.holes, backgroundSize: '14px 14px', backgroundPosition: '4px 3px', backgroundRepeat: 'repeat-x',
                  cursor: 'pointer', border: 0, padding: 0, outline: i === cur ? `3px solid ${DESIGN_COLOUR.ink}` : 'none', outlineOffset: -3 }} />
            ))}
          </div>
          <div style={{ display: 'flex' }}>
            {segs.map((s, i) => (
              <button key={i} type="button" onClick={() => setSeg(i)}
                style={{ flex: s.w, textAlign: 'center', cursor: 'pointer', padding: '4px 2px', fontSize: 12, lineHeight: 1.25, background: 'none', border: 0, minWidth: 0,
                  fontWeight: i === cur ? 700 : 400, color: i === cur ? 'var(--sr-pri)' : 'inherit' }}>
                <div style={{ fontSize: 16 }}>↑</div>{s.n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="sr-grid sr-g2" style={{ marginTop: 14 }}>
        <div className="sr-card" data-testid="dm-segment-card" data-segment={cur}>
          <div className="sr-row"><h3>{sg.n}</h3><span className="sr-chip">{Math.round((sg.w / tot) * 100)}% · about {Math.round((sg.w / tot) * g.m)} min</span></div>
          <SegmentField genre={g.n} segment={cur} field="name" stored={sg.n} label="Segment name" />
          <SegmentField genre={g.n} segment={cur} field="note" stored={sg.note} label="Costume note" rows={3} />
          <div className="sr-grid sr-g2">
            <div className="sr-fld"><label>Share of film (relative)</label>
              <select className="sr-in" value={sg.w} disabled={readOnly} onChange={(e) => saveSegment(g.n, cur, { weight: Number(e.target.value) })} data-testid="dm-segment-weight">
                {Array.from({ length: 40 }, (_, i) => i + 2).map((w) => <option key={w} value={w}>{w}</option>)}
              </select></div>
            <SegmentColour genre={g.n} segment={cur} stored={sg.c} />
          </div>
        </div>
        <div className="sr-card sr-h">
          <h3>Your film, scene by scene</h3>
          <div className="sr-sub" style={{ margin: '2px 0 8px' }}>Focal garment colour per scene. ◆ hinge, ■ ending, stripe = accent.</div>
          <div style={{ display: 'flex', gap: 3 }} data-testid="dm-film-strip">
            {data.scenes.map((s) => {
              const focal = s.input.focalCharacterId;
              const c = focal === null ? undefined : costumeIn(s, focal);
              const col = c?.attrs.colour ?? null;
              const acc = c?.attrs.accent ?? null;
              return (
                <button key={s.key} type="button" onClick={() => go(tab, s.key)} title={col === null ? `${s.label}: no focal garment colour set` : s.label}
                  style={{ flex: 1, cursor: 'pointer', textAlign: 'center', background: 'none', border: 0, padding: 0, minWidth: 0 }} data-testid="dm-film-scene" data-scene={s.key}>
                  <div style={{ height: 16, fontSize: 11, color: 'var(--sr-och)' }}>{s.key === data.story.hingeKey ? '◆' : s.key === data.story.endingKey ? '■' : ''}</div>
                  <div style={{ height: 40, background: col ?? DESIGN_COLOUR.unset, boxShadow: acc === null ? undefined : `inset 0 -8px 0 ${acc}`, opacity: s.key === scene.key ? 1 : 0.7,
                    outline: s.key === scene.key ? `3px solid ${DESIGN_COLOUR.ink}` : 'none', outlineOffset: -3 }} />
                  <div className="sr-mono" style={{ fontSize: 10, color: 'var(--sr-mut)', minHeight: 12 }}>{barLabel(s)}</div>
                </button>
              );
            })}
          </div>
          <div className="sr-note" style={{ marginTop: 8 }}>Compare this strip with the genre rhythm above. Where does your film change look, and does the genre expect it there?</div>
        </div>
      </div>
    </div>
  );
}

/* ── 05 · psychology ─────────────────────────────────────────────────────── */

function Psychology({ reading, onRead, onLeave }: { reading: string; onRead: (id: string) => void; onLeave: Leave }): React.ReactElement {
  const { setRegion } = useSr();
  const [filter, setFilter] = useState('All');
  const P0 = DESIGN_PSYCHOLOGY.find((x) => x.id === reading) ?? DESIGN_PSYCHOLOGY[0];
  const list = DESIGN_PSYCHOLOGY.filter((x) => filter === 'All' || stageOf(x.st)?.n === filter);
  if (P0 === undefined) return <></>;
  return (
    <div data-testid="dm-psych">
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Design psychology · read and apply</h3>
          <div className="sr-sub">Filter by design-thinking stage. Evidence tags show how well established each idea is.</div></div>
        <span className="sr-sp" />
        <div className="sr-seg" style={{ flexWrap: 'wrap' }} role="group" aria-label="Stage">
          {['All', ...DESIGN_STAGES.map((s) => s.n)].map((f) => (
            <button key={f} type="button" className={filter === f ? 'sr-on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid="dm-psych-filter">{f}</button>
          ))}
        </div>
      </div>
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,.9fr) minmax(0,1.3fr)', gap: 16 }}>
        <div>
          {list.length === 0 ? <div className="sr-empty">Nothing at this stage yet.</div> : list.map((x) => (
            <button key={x.id} type="button" className="sr-chk sr-hv" onClick={() => onRead(x.id)} data-testid="dm-principle" data-principle={x.id}
              style={{ cursor: 'pointer', gridTemplateColumns: '1fr auto', width: '100%', textAlign: 'left', border: 0, font: 'inherit', color: 'inherit',
                ...(x.id === P0.id ? { background: 'var(--sr-hov)', boxShadow: 'inset 3px 0 0 var(--sr-pri)' } : { background: 'none' }) }}>
              <div><b>{x.n}</b><div className="sr-note">{x.t}</div></div><EvidenceChip ev={x.ev} />
            </button>
          ))}
        </div>
        <div className="sr-card" data-testid="dm-reading" data-principle={P0.id}>
          <div className="sr-row"><h3>{P0.n}</h3><span className="sr-sp" /><EvidenceChip ev={P0.ev} /></div>
          <p style={{ font: '500 16px Inter', margin: '8px 0' }}>{P0.t}</p>
          {P0.p.map((t) => <p key={t} style={{ fontSize: 14, lineHeight: 1.6, margin: '8px 0' }}>{t}</p>)}
          <div className="sr-chk" style={{ background: 'var(--sr-shade)', marginTop: 6 }}><div className="sr-ic" style={{ background: 'var(--sr-och)' }}>✎</div>
            <div><b>For the costume</b><div className="sr-note">{P0.cos}</div></div><span /></div>
          <div className="sr-row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <span className="sr-chip sr-pri">Stage: {stageOf(P0.st)?.n}</span>
            <span className="sr-chip">Brain: {SR_REGIONS[P0.reg].name}</span>
            <button type="button" className="sr-btn sr-s" onClick={() => { setRegion(P0.reg); onLeave('brain'); }} data-testid="dm-open-region">Open brain region</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 06 · match table ────────────────────────────────────────────────────── */

function MatchTable({ onRead, onLeave }: { onRead: (id: string) => void; onLeave: Leave }): React.ReactElement {
  const { data, setRegion } = useSr();
  return (
    <div data-testid="dm-match">
      <div className="sr-row" style={{ marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Match table</h3>
          <div className="sr-sub">Each principle matched to a design-thinking stage, a brain system, a costume action, and the scene in this film where it matters most.</div></div>
      </div>
      <div className="sr-card" style={{ overflowX: 'auto' }}>
        <table className="sr-tbl">
          <thead><tr><th>Principle</th><th>Stage</th><th>Brain system</th><th>Costume action</th><th>Best test scene</th><th>Evidence</th></tr></thead>
          <tbody>
            {DESIGN_PSYCHOLOGY.map((p) => {
              const st = stageOf(p.st);
              const best = bestTestScene(p.id, data);
              return (
                <tr key={p.id} data-testid="dm-match-row" data-principle={p.id}>
                  <td><button type="button" className="sr-hv" onClick={() => onRead(p.id)} data-testid="dm-match-principle" style={{ cursor: 'pointer', color: 'var(--sr-pri)', fontWeight: 700, background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left' }}>{p.n}</button></td>
                  <td><span className="sr-chip" style={{ background: st?.c }}>{st?.n}</span></td>
                  <td><button type="button" className="sr-chip sr-pri" onClick={() => { setRegion(p.reg); onLeave('brain'); }} style={{ cursor: 'pointer', border: 0 }}>{SR_REGIONS[p.reg].name.split(' (')[0]}</button></td>
                  <td className="sr-note">{p.cos}</td>
                  <td>{best === null
                    ? <span className="sr-note" title={`Needs ${BEST_NEEDS[p.id] ?? 'more set on the scenes'}`} data-testid="dm-best" data-scene="">— needs {BEST_NEEDS[p.id] ?? 'more set on the scenes'}</span>
                    : <button type="button" className="sr-chip sr-och" onClick={() => onLeave('scene', best.key)} style={{ cursor: 'pointer', border: 0 }} data-testid="dm-best" data-scene={best.key}>{best.label}</button>}</td>
                  <td><EvidenceChip ev={p.ev} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="sr-note" style={{ marginTop: 8 }}>The test scene is chosen by a simple rule per principle, for example the scene with the most people for grouping or the lowest contrast for figure and ground. It is a place to start looking.</div>
    </div>
  );
}

/* ── the module ──────────────────────────────────────────────────────────── */

export function DesignModule({ sub, onSub, onLeave }: { sub: DesignSub; onSub: (s: DesignSub) => void; onLeave: Leave }): React.ReactElement {
  const [reading, setReading] = useState(DESIGN_PSYCHOLOGY[0]?.id ?? '');
  const read = (id: string): void => { setReading(id); onSub('psych'); };
  return (
    <div data-testid="dm-module" data-sub={sub}>
      <div className="sr-note sr-dtnote" style={{ marginBottom: 12 }}>Design mapping is its own framework, separate from the scene analysis. Scene-specific parts use the scene chosen on the left.</div>
      {sub === 'map' ? <DesignMap />
        : sub === 'process' ? <ProcessLoop onSub={onSub} />
          : sub === 'questions' ? <SevenQuestions />
            : sub === 'anatomy' ? <FilmAnatomy />
              : sub === 'psych' ? <Psychology reading={reading} onRead={read} onLeave={onLeave} />
                : <MatchTable onRead={read} onLeave={onLeave} />}
    </div>
  );
}
