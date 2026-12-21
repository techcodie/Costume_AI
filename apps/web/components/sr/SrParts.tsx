'use client';

/**
 * Scene Research's shared parts: fields that save, the teacher's figures and frame, and the words for
 * a value nobody has set.
 *
 * A text field keeps what is being typed: it saves 0.7 s after typing stops (and on leaving the field),
 * and an answer from the server never replaces a field that is being typed in or waiting to save.
 */
import { useEffect, useId, useRef, useState } from 'react';

import { withCorrectedText, shownHeading } from '../../lib/heading-correction';
import type { DialogueLevel, SceneAnalysis, SrScene } from '../../lib/scene-research';
import { SR_COLOUR, luminance, shadeHex } from '../../lib/scene-research-content';
import { useSr } from './SrContext';

/** "not set" — said, never drawn as a value. */
export function Unset({ what = 'not set' }: { what?: string }): React.ReactElement {
  return <span className="sr-unset">{what}</span>;
}

/** The inputs a figure needs, in words: "needs tension, set colour". */
export function Needs({ needs, testid }: { needs: readonly string[]; testid?: string }): React.ReactElement | null {
  if (needs.length === 0) return null;
  return <span className="sr-needs" data-testid={testid}>needs {needs.join(', ')}</span>;
}

/** A figure from the engine, or "—" with what it needs. */
export function Figure({ value, format = (v) => String(Math.round(v)), needs = [], testid }: {
  value: number | null | undefined; format?: (v: number) => string; needs?: readonly string[]; testid?: string;
}): React.ReactElement {
  if (value === null || value === undefined) {
    return <span data-testid={testid} data-value="">—{needs.length > 0 ? <> <Needs needs={needs} /></> : null}</span>;
  }
  return <span data-testid={testid} data-value={String(value)}>{format(value)}</span>;
}

export function TextField({ value, onSave, testid, label, rows, placeholder }: {
  value: string | null; onSave: (v: string | null) => void; testid: string; label: string; rows?: number; placeholder?: string;
}): React.ReactElement {
  const { readOnly } = useSr();
  const [v, setV] = useState(value ?? '');
  const latest = useRef(v);
  const timer = useRef<number | null>(null);
  const focused = useRef(false);
  const id = useId();
  useEffect(() => {
    if (timer.current === null && !focused.current) { setV(value ?? ''); latest.current = value ?? ''; }
  }, [value]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  const norm = (s: string): string | null => (s.trim() === '' ? null : s);
  const flush = (): void => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current); timer.current = null;
    onSave(norm(latest.current));
  };
  const change = (next: string): void => {
    setV(next); latest.current = next;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = null; onSave(norm(latest.current)); }, 700);
  };
  const common = {
    id, className: 'sr-in', value: v, disabled: readOnly, placeholder, 'data-testid': testid,
    onFocus: () => { focused.current = true; },
    onBlur: () => { focused.current = false; flush(); },
  };
  return (
    <div className="sr-fld">
      <label htmlFor={id}>{label}</label>
      {rows === undefined
        ? <input {...common} onChange={(e) => change(e.target.value)} />
        : <textarea {...common} rows={rows} onChange={(e) => change(e.target.value)} />}
    </div>
  );
}

export function SelectField<T extends string | number>({ value, options, onSave, testid, label, unsetLabel = 'not set', allowUnset = true }: {
  value: T | null; options: readonly (readonly [T, string])[]; onSave: (v: T | null) => void; testid: string; label: string;
  unsetLabel?: string; allowUnset?: boolean;
}): React.ReactElement {
  const { readOnly } = useSr();
  const id = useId();
  /* A value kept that is no longer among the choices — a hinge scene a re-parse rewrote, a focal character who left
     the scene. A select whose value matches no option shows its FIRST option, which here is "not set" or another
     scene: a picture of a choice nobody made. It says what happened instead, until a choice is made. */
  const stale = value !== null && !options.some(([k]) => String(k) === String(value));
  return (
    <div className="sr-fld">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="sr-in" value={value === null ? '' : String(value)} disabled={readOnly} data-testid={testid}
        data-set={value === null ? 'false' : stale ? 'stale' : 'true'}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') { onSave(null); return; }
          const hit = options.find(([k]) => String(k) === raw);
          if (hit !== undefined) onSave(hit[0]);
        }}>
        {allowUnset || value === null ? <option value="">{unsetLabel}</option> : null}
        {stale ? <option value={String(value)} disabled>chosen before, no longer in this draft</option> : null}
        {options.map(([k, l]) => <option key={String(k)} value={String(k)}>{l}</option>)}
      </select>
    </div>
  );
}

/** A colour, or "not set". The picker starts on a neutral swatch that is not a value; choosing one saves it. */
export function ColourField({ value, onSave, testid, label }: {
  value: string | null; onSave: (v: string) => void; testid: string; label: string;
}): React.ReactElement {
  const { readOnly } = useSr();
  const id = useId();
  const timer = useRef<number | null>(null);
  const [shown, setShown] = useState(value ?? SR_COLOUR.unset);
  useEffect(() => { if (timer.current === null) setShown(value ?? SR_COLOUR.unset); }, [value]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  return (
    <div className="sr-fld">
      <label htmlFor={id}>{label}</label>
      <div className="sr-row">
        <input id={id} type="color" className="sr-in" style={{ padding: 2, height: 34, width: 48 }} value={shown} disabled={readOnly} data-testid={testid}
          data-set={value === null ? 'false' : 'true'}
          onChange={(e) => {
            const next = e.target.value;
            setShown(next);
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => { timer.current = null; onSave(next); }, 350);
          }} />
        <span className="sr-mono" style={{ fontSize: 11 }}>{value === null ? <Unset /> : value}</span>
      </div>
    </div>
  );
}

/** A scene's length as the industry says it: "3 2/8 pages". */
export function eighthsText(e: number | null): string | null {
  if (e === null) return null;
  const whole = Math.floor(e / 8); const part = e % 8;
  return `${whole > 0 ? `${whole}${part > 0 ? ' ' : ''}` : ''}${part > 0 ? `${part}/8` : ''}${whole === 0 && part === 0 ? '0' : ''} page${e === 8 ? '' : 's'}`;
}

/**
 * The scene's dialogue level: the designer's override, else the script's. A scene added by hand is not in
 * the script, so it has no level until the designer sets one (`level` null).
 */
export function dialogueOf(s: SrScene): { level: DialogueLevel | null; byScript: boolean } {
  return s.input.dialogue === null ? { level: s.dialogueFromScript, byScript: true } : { level: s.input.dialogue, byScript: false };
}

/** The level in words: "light", or that no level is known. */
export const dialogueWords = (d: { level: DialogueLevel | null; byScript: boolean }): string =>
  (d.level === null ? 'dialogue not set (the scene is not in the script)' : `${d.level} dialogue${d.byScript ? ' (by the script)' : ''}`);

/** The scene's slug without its INT./EXT., as his rail shows it. */
export const placeOf = (slug: string): string => slug.replace(/^(INT\.?\/EXT\.?|INT\.?|EXT\.?|I\/E\.?)\s*/i, '');

/* ── his figures ─────────────────────────────────────────────────────────── */

const BODY: Record<string, string> = {
  structured: 'M-30 -160 L30 -160 L36 -90 L30 -42 L-30 -42 L-36 -90 Z',
  flowing: 'M-24 -160 L24 -160 L46 -20 L-46 -20 Z',
  oversized: 'M-42 -160 L42 -160 L46 -55 L-46 -55 Z',
  fitted: 'M-24 -160 L24 -160 L21 -100 L26 -42 L-26 -42 L-21 -100 Z',
};
const BELT: Record<string, number> = { structured: 32, flowing: 34, oversized: 42, fitted: 24 };

interface FigLook { colour: string | null; accent: string | null; silhouette: string | null; texture: number | null }

/** One of his figures. A look with no colour set is drawn as an outline, not a guessed colour. */
function Fig({ look, skin, x, y, s, heat, rank, ids, testid }: {
  look: FigLook; skin: string | null; x: number; y: number; s: number; heat: number; rank: number; ids: { tx: string; heat: string }; testid: string;
}): React.ReactElement {
  const sil = look.silhouette ?? 'fitted';
  const body = BODY[sil] ?? BODY['fitted'] ?? '';
  const set = look.colour !== null;
  const col = look.colour ?? SR_COLOUR.white;
  const leg = sil === 'flowing' ? SR_COLOUR.hair : set ? shadeHex(col, -0.22) : SR_COLOUR.unset;
  const bw = BELT[sil] ?? 24;
  return (
    <g transform={`translate(${x},${y}) scale(${s})`} data-testid={testid} data-colour-set={set ? 'true' : 'false'}>
      <ellipse cx="0" cy="2" rx="40" ry="6" fill={SR_COLOUR.shadow} />
      <rect x="-15" y="-52" width="12" height="52" fill={leg} /><rect x="3" y="-52" width="12" height="52" fill={leg} />
      <path d={body} fill={col} stroke={set ? 'none' : SR_COLOUR.hollow} strokeWidth={set ? 0 : 2} strokeDasharray={set ? undefined : '6 5'} />
      {set && look.texture !== null ? <path d={body} fill={`url(#${ids.tx})`} opacity={look.texture / 22} /> : null}
      {look.accent !== null ? (
        <>
          <path d="M-11 -160 L0 -138 L11 -160 Z" fill={look.accent} />
          <rect x={-bw} y="-104" width={bw * 2} height="6" fill={look.accent} />
        </>
      ) : null}
      <rect x="-5" y="-173" width="10" height="14" fill={skin ?? SR_COLOUR.unset} />
      <ellipse cx="0" cy="-188" rx="14" ry="17" fill={skin ?? SR_COLOUR.unset} stroke={skin === null ? SR_COLOUR.hollow : 'none'} strokeDasharray={skin === null ? '4 3' : undefined} />
      <path d="M-14 -192 Q0 -212 14 -192 Q10 -200 0 -201 Q-10 -200 -14 -192Z" fill={SR_COLOUR.hair} />
      {heat > 0 ? <circle cx="0" cy="-105" r={55 + heat * 40} fill={`url(#${ids.heat})`} opacity={0.25 + heat * 0.7} /> : null}
      {rank > 0 ? (
        <>
          <circle cx="0" cy="-226" r="10" fill={SR_COLOUR.ink} />
          <text x="0" y="-222" textAnchor="middle" style={{ font: "600 12px 'JetBrains Mono'", fill: SR_COLOUR.white }}>{rank}</text>
        </>
      ) : null}
    </g>
  );
}

/**
 * His frame: the scene's set colour behind the figures of everyone in it, each in the costume the team
 * made for this scene. With "heat" on, his saliency from the engine: a glow and a reading-order number.
 */
export function SceneFrame({ scene, analysis, heat }: { scene: SrScene; analysis: SceneAnalysis | undefined; heat: boolean }): React.ReactElement {
  const { data, costumeIn, character } = useSr();
  const uid = useId().replace(/:/g, '');
  const ids = { tx: `sr-tx-${uid}`, heat: `sr-heat-${uid}`, fb: `sr-fb-${uid}` };
  const W = 640; const H = 300;
  const people = scene.characters;
  const gap = W / (people.length + 1);
  const bg = scene.input.setColour;
  const order = (analysis?.saliency ?? []).map((x) => x.characterId);
  const labelInk = bg !== null && luminance(bg) <= 0.35 ? SR_COLOUR.white : SR_COLOUR.ink;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', borderRadius: 10, display: 'block' }} data-testid="sr-frame" data-set-colour={bg ?? ''}>
      <defs>
        <pattern id={ids.tx} width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 L6 0" stroke={SR_COLOUR.texture} strokeWidth="1.2" /></pattern>
        <radialGradient id={ids.heat}><stop offset="0" stopColor={SR_COLOUR.heat} stopOpacity=".9" /><stop offset="1" stopColor={SR_COLOUR.heat} stopOpacity="0" /></radialGradient>
        {bg !== null ? (
          <linearGradient id={ids.fb} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={bg} /><stop offset="1" stopColor={shadeHex(bg, -0.08)} /></linearGradient>
        ) : null}
      </defs>
      <rect width={W} height={H} fill={bg === null ? SR_COLOUR.shade : `url(#${ids.fb})`} />
      <rect y="262" width={W} height="38" fill={bg === null ? SR_COLOUR.shade2 : shadeHex(bg, 0.06)} />
      {people.map((p, i) => {
        const c = costumeIn(scene, p.id);
        const ch = character(p.id);
        const tone = ch?.skinTone ?? null;
        const skin = tone === null ? null : data.vocab.skinTones[tone - 1] ?? null;
        const sal = analysis?.saliency.find((x) => x.characterId === p.id)?.score ?? 0;
        const focal = scene.input.focalCharacterId === p.id;
        return (
          <Fig key={p.id} testid="sr-figure" look={{
            colour: c?.attrs.colour ?? null, accent: c?.attrs.accent ?? null, silhouette: c?.attrs.silhouette ?? null, texture: c?.attrs.texture ?? null,
          }} skin={skin} x={gap * (i + 1)} y={268} s={focal ? 0.98 : 0.82} heat={heat ? sal : 0} rank={heat && order.includes(p.id) ? order.indexOf(p.id) + 1 : 0} ids={ids} />
        );
      })}
      <text x="12" y="20" style={{ font: "500 11px 'JetBrains Mono'", fill: labelInk }}>
        {withCorrectedText(shownHeading(scene))}{scene.input.light === null ? '' : ` · ${scene.input.light}`}{bg === null ? ' · set colour not set' : ''}
      </text>
    </svg>
  );
}

/** A small colour swatch, or a dashed empty one when no colour is set. */
export function Swatch({ hex, size = 20, title }: { hex: string | null; size?: number; title?: string }): React.ReactElement {
  return (
    <span className="sr-sw" title={title} style={{
      background: hex ?? 'transparent', width: size, height: size,
      outline: hex === null ? `1px dashed ${SR_COLOUR.dashed}` : undefined,
    }} data-set={hex === null ? 'false' : 'true'} />
  );
}
