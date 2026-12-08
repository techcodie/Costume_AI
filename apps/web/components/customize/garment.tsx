/**
 * SIR'S GARMENT, DRAWN AS HIS STUDIO DRAWS IT (his `renderPhoto`, `ART`, `PAT`
 * and `IC`, 7 December): the product's photograph, the garment's colour
 * multiplied into it, his fabric texture and all-over print over it, and what
 * is placed on it — every layer masked by the photograph itself, so a cut-out
 * picture (a PNG or WebP with a clear background) takes the colour only where
 * there is cloth.
 */
import { useId } from 'react';

import { FONTS, textureOf, tintOf, type ArtKey, type PatternKey, type PlacedItem, type Side } from '../../lib/customize';

/** His icon paths (`IC`), drawn as he draws them: 24-unit strokes, round caps. */
const IC = {
  x: 'M6 6l12 12|M18 6L6 18', plus: 'M12 5v14|M5 12h14', back: 'M19 12H5|M11 6l-6 6 6 6', print: 'M4 4h16v16H4z|M4 15l5-5 4 4 3-3 4 4',
  emb: 'M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z|M5 17l.8 2 2 .8-2 .8L5 22l-.8-1.4L2 20l2.2-1z', text: 'M5 6V4h14v2|M12 4v16|M9 20h6',
  palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2 0-2.5 1.5-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z|M7.5 11h.01|M10 7.5h.01|M14.5 7.5h.01',
  fabric: 'M12 3l9 5-9 5-9-5z|M3 13l9 5 9-5|M3 17.5l9 5 9-5', tag: 'M3 12V4h8l10 10-8 8z|M7.5 8h.01', ruler: 'M3 16l13-13 5 5L8 21z|M7 12l2 2|M10 9l2 2|M13 6l2 2',
  heart: 'M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z', shirt: 'M20.4 6.3L16 3l-2 2a4 4 0 0 1-4 0L8 3 3.6 6.3l2 4.2 2.4-1V21h8V9.5l2.4 1z',
  edit: 'M4 20l4-1L19 8l-3-3L5 16z', trash: 'M3 6h18|M8 6V4h8v2|M19 6l-1 14H6L5 6', save: 'M5 3h12l2 2v16H5z|M8 3v6h8V3|M8 21v-7h8v7',
  up: 'M12 16V4|M7 9l5-5 5 5|M5 20h14', copy: 'M9 9h11v11H9z|M5 15H4V4h11v1', ship: 'M3 12l18-8-8 18-2-8z', pin: 'M12 17v5|M9 3h6l-1 6 3 3v2H7v-2l3-3z',
  front: 'M4 5h16v14H4z',
} as const;
export type IconName = keyof typeof IC;

export function Ico({ n, s = 14, w = 2 }: { n: IconName; s?: number; w?: number }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {IC[n].split('|').map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** His ten drawings (`ART`), centred on 0,0 in a 40-unit square. */
export function Art({ a, c }: { a: ArtKey; c: string }): React.ReactElement {
  switch (a) {
    case 'sun': return <><circle r={8} fill={c} />{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d="M0 -12V-16" stroke={c} strokeWidth={2.2} strokeLinecap="round" transform={`rotate(${i * 45})`} />)}</>;
    case 'bolt': return <path d="M3 -16L-9 2H-1L-4 16L10 -4H1Z" fill={c} />;
    case 'wave': return <g fill="none" stroke={c} strokeWidth={3} strokeLinecap="round"><path d="M-15 -6q4-6 7.5 0t7.5 0 7.5 0 7.5 0" /><path d="M-15 2q4-6 7.5 0t7.5 0 7.5 0 7.5 0" /><path d="M-15 10q4-6 7.5 0t7.5 0 7.5 0 7.5 0" /></g>;
    case 'smile': return <><circle r={14} fill={c} /><circle cx={-5} cy={-4} r={2} fill="#111" /><circle cx={5} cy={-4} r={2} fill="#111" /><path d="M-7 4q7 8 14 0" fill="none" stroke="#111" strokeWidth={2} strokeLinecap="round" /></>;
    case 'star': return <path d="M0 -15L4.4 -4.8 15 -4.6 6.8 2.4 9.6 13 0 7 -9.6 13 -6.8 2.4 -15 -4.6 -4.4 -4.8Z" fill={c} />;
    case 'heart': return <path d="M0 13S-14 5-14 -4a7 7 0 0 1 14 -2 7 7 0 0 1 14 2C14 5 0 13 0 13Z" fill={c} />;
    case 'snow': return <g stroke={c} strokeWidth={2.4} strokeLinecap="round"><path d="M0 -14V14M-13 -7L13 7M-13 7L13 -7" /></g>;
    case 'clap': return <><g fill={c}><rect x={-14} y={-4} width={28} height={16} rx={2} /><path d="M-14 -6L-11 -14L-5 -8L-2 -15L4 -9L7 -16L14 -8L14 -6Z" /></g><path d="M-8 -4L-4 -9M0 -4L4 -9M8 -4L12 -9" stroke="#fff" strokeWidth={2} /></>;
    case 'leaf': return <><path d="M-12 12Q-12 -12 12 -12Q12 12 -12 12Z" fill={c} /><path d="M-12 12L6 -6" stroke="#fff" strokeWidth={1.6} /></>;
    case 'crest': return <><path d="M-12 -14H12V2Q12 12 0 16Q-12 12 -12 2Z" fill={c} /><path d="M-5 -6H5M0 -9V10" stroke="#fff" strokeWidth={2} /></>;
  }
}

/** His all-over prints (`PAT`), one 12-unit tile. */
export function PatternTile({ k, c }: { k: PatternKey; c: string }): React.ReactElement {
  switch (k) {
    case 'dots': return <><circle cx={6} cy={6} r={2.2} fill={c} /><circle cx={12} cy={12} r={2.2} fill={c} /></>;
    case 'stripes': return <rect width={6} height={12} fill={c} />;
    case 'plaid': return <><rect width={12} height={3} fill={c} opacity={0.6} /><rect width={3} height={12} fill={c} opacity={0.6} /></>;
    case 'check': return <><rect width={6} height={6} fill={c} /><rect x={6} y={6} width={6} height={6} fill={c} /></>;
    case 'wave': return <path d="M0 6Q3 1 6 6T12 6" fill="none" stroke={c} strokeWidth={1.6} />;
    case 'bloom': return <><circle cx={6} cy={6} r={3} fill={c} /><circle cx={6} cy={6} r={1.2} fill="#fff" /></>;
  }
}

/** His fabric textures, one 6-unit tile. */
function Texture({ t }: { t: 'fleece' | 'denim' | 'linen' | 'wool' }): React.ReactElement {
  if (t === 'fleece') return <circle cx={2} cy={2} r={0.7} fill="#0000001a" />;
  if (t === 'denim') return <path d="M0 6L6 0" stroke="#0000001f" strokeWidth={0.7} />;
  if (t === 'linen') return <path d="M0 3H6M3 0V6" stroke="#00000018" strokeWidth={0.5} />;
  return <path d="M0 3L1.5 0L3 3L4.5 0L6 3" fill="none" stroke="#0000001a" strokeWidth={0.6} />;
}

/** One placed item's drawing, embroidered when it is (his stitched look: a soft shadow and a dashed thread). */
function ItemInner({ it, fileUrl }: { it: PlacedItem; fileUrl: (id: string) => string | null }): React.ReactElement | null {
  const c = it.c ?? '#111111';
  let inner: React.ReactElement | null = null;
  if (it.k === 'art' && it.a !== undefined) inner = <Art a={it.a} c={c} />;
  else if (it.k === 'text' && it.t !== undefined) {
    inner = <text textAnchor="middle" dominantBaseline="middle" fontFamily={FONTS[it.f ?? 'serif'].family} fontSize={14} fontWeight={700} fill={c}>{it.t}</text>;
  } else if (it.k === 'img' && it.file !== undefined) {
    const href = fileUrl(it.file);
    const ar = it.ar ?? 1;
    inner = href === null ? null : <image href={href} x={-15} y={-15 * ar} width={30} height={30 * ar} preserveAspectRatio="xMidYMid meet" />;
  }
  if (inner === null) return null;
  if (it.m !== 'emb') return inner;
  return (
    <>
      <g transform="translate(.7 .9)" opacity={0.28}>{inner}</g>
      <g style={{ paintOrder: 'stroke' }} stroke="#00000055" strokeWidth={0.5} strokeDasharray="1.2 .8">{inner}</g>
    </>
  );
}

/** His selection outline (`redrawStage`): the item's own box, measured once it is drawn, two units clear of it. */
function fitSelection(inner: SVGGElement | null): void {
  if (inner === null) return;
  const rect = inner.nextElementSibling;
  if (rect === null || typeof inner.getBBox !== 'function') return;
  const b = inner.getBBox();
  if (b.width === 0 && b.height === 0) return;
  rect.setAttribute('x', String(b.x - 2));
  rect.setAttribute('y', String(b.y - 2));
  rect.setAttribute('width', String(b.width + 4));
  rect.setAttribute('height', String(b.height + 4));
}

export interface GarmentLook {
  img: string | null; garmentHex: string | null; fabric: string | null; pattern: { k: PatternKey; c: string } | null; items: readonly PlacedItem[];
}

/**
 * The garment on his 200 × 200 stage. The photograph sits in a 176-unit square at the stage's foot and is fitted
 * inside it, keeping its shape; the mask uses the same square, so every layer lines up with the cloth.
 */
export function Garment({ look, side, fileUrl, selected, onItemDown, title }: {
  look: GarmentLook; side: Side; fileUrl: (id: string) => string | null;
  selected?: number | null; onItemDown?: (e: React.PointerEvent<SVGGElement>, id: number) => void; title?: string;
}): React.ReactElement {
  const u = `g${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const tint = tintOf(look.garmentHex);
  const tex = textureOf(look.fabric);
  const box = { x: 12, y: 10, width: 176, height: 176 };
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" className="sv-dsv" role="img" aria-label={title ?? 'Garment'} data-side={side}>
      <defs>
        {look.img === null ? null : (
          <mask id={`${u}m`} style={{ maskType: 'alpha' }}><image href={look.img} {...box} preserveAspectRatio="xMidYMid meet" /></mask>
        )}
        {tex === null ? null : <pattern id={`${u}t`} width={6} height={6} patternUnits="userSpaceOnUse"><Texture t={tex} /></pattern>}
        {look.pattern === null ? null : <pattern id={`${u}p`} width={12} height={12} patternUnits="userSpaceOnUse"><PatternTile k={look.pattern.k} c={look.pattern.c} /></pattern>}
      </defs>
      {look.img === null ? <text x={100} y={100} textAnchor="middle" fontSize={9} fill="#8a8a8a">No picture yet</text>
        : <image href={look.img} {...box} preserveAspectRatio="xMidYMid meet" />}
      <g mask={look.img === null ? undefined : `url(#${u}m)`}>
        {tint === null ? null : <rect width={200} height={200} fill={tint} style={{ mixBlendMode: 'multiply' }} />}
        {tex === null ? null : <rect width={200} height={200} fill={`url(#${u}t)`} />}
        {look.pattern === null ? null : <rect width={200} height={200} fill={`url(#${u}p)`} opacity={0.8} style={{ mixBlendMode: 'multiply' }} />}
        {look.items.map((it) => (
          <g key={it.id} data-it={it.id} transform={`translate(${it.x} ${it.y}) rotate(${it.r}) scale(${it.s})`}
            onPointerDown={onItemDown === undefined ? undefined : (e) => onItemDown(e, it.id)}>
            <g data-in ref={selected === it.id ? fitSelection : undefined}><ItemInner it={it} fileUrl={fileUrl} /></g>
            {selected === it.id ? <rect data-ui x={-18} y={-18} width={36} height={36} fill="none" stroke="#ec7aa0" strokeWidth={1} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null}
          </g>
        ))}
      </g>
      {side === 'back' ? <text x={8} y={14} fontFamily="monospace" fontSize={7} fill="#888">BACK</text> : null}
    </svg>
  );
}
