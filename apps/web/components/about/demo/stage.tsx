'use client';
/**
 * THE DEMO STAGE'S PARTS — his demo helpers (`head`, `bar`, `tg`, `av`,
 * `lb`, `IK`, the typed text and the counters), as React, drawing into his
 * `.sv-dm-app` markup so his stylesheet applies unchanged.
 *
 * His engine walked the DOM on every step and toggled classes on whatever
 * carried `data-s` (shown from a step), `data-v` (in the layout only within a
 * range), `data-x` (faded out within a range), `data-h` (ringed on exact
 * steps) and `data-c` (where the drawn cursor goes). Here the step is
 * context and `<S>` works the classes out as it renders; the attributes stay,
 * because his rules select on them.
 *
 * His pictures (`ph`, `pic`) are photographs, which are not copied into the
 * repo: `<Tile>` draws the place a picture stood, in the demo's colour with
 * an icon, as the other About pages draw theirs.
 */
import { createContext, createElement, useContext, useEffect, useState } from 'react';

import { hitsStep, inRange } from '../../../lib/demo-studio';
import type { StudioIconName } from '../../../lib/studio-icons';
import { StudioIcon } from '../../studio/StudioIcon';

/** The step the stage is on, and whether the visitor asked for less motion (then nothing types or counts). */
export const StepContext = createContext<{ k: number; still: boolean }>({ k: 0, still: false });

type Css = React.CSSProperties & Record<`--${string}`, string | number>;
type Tag = 'div' | 'span' | 'b' | 'i' | 'em' | 'small' | 'p' | 'tr' | 'td' | 'mark';

export interface StepProps {
  /** Shown from this range of steps (his `data-s`). */
  s?: string;
  /** In the layout only within this range (his `data-v`). */
  v?: string;
  /** Faded out within this range (his `data-x`). */
  x?: string;
  /** Ringed on these exact steps (his `data-h`). */
  h?: string;
  /** The cursor goes here on these exact steps (his `data-c`). */
  c?: string;
  className?: string;
  style?: Css;
  children?: React.ReactNode;
}

const join = (...xs: (string | false | null | undefined)[]): string | undefined => {
  const out = xs.filter((x): x is string => typeof x === 'string' && x !== '').join(' ');
  return out === '' ? undefined : out;
};

/** One element of the stage, with his step attributes worked out for the current step. */
export function S({ as = 'div', s, v, x, h, c, className, style, children }: StepProps & { as?: Tag }): React.ReactElement {
  const { k } = useContext(StepContext);
  return createElement(as, {
    className: join(
      className,
      s !== undefined && inRange(s, k) && 'sv-on',
      v !== undefined && inRange(v, k) && 'sv-vis',
      x !== undefined && inRange(x, k) && 'sv-gone',
      h !== undefined && hitsStep(h, k) && 'sv-hl',
    ),
    style, 'data-s': s, 'data-v': v, 'data-x': x, 'data-h': h, 'data-c': c,
  }, children);
}

export const css = (o: Css): Css => o;

/** His `head(label, title, right)`. */
export function Head({ l, t, r }: { l: string; t: string; r?: React.ReactNode }): React.ReactElement {
  return (
    <div className="sv-row" style={{ marginBottom: 10 }}>
      <div><span className="sv-lb">{l}</span><div className="sv-tt">{t}</div></div>
      {r === undefined ? null : <span className="sv-sp">{r}</span>}
    </div>
  );
}

/** His `bar(width, colour, step)`: a bar that fills to its width when its step comes. */
export function Bar({ w, colour, s, style }: { w: number; colour: string; s: string; style?: Css }): React.ReactElement {
  return <em className="sv-bx" style={style}><S as="b" className="sv-fill" s={s} style={css({ '--sv-w': `${w}%`, background: colour })} /></em>;
}

/** His `tg(text, colour)`. */
export function Tg({ col = '#7a3cff', children, ...step }: Omit<StepProps, 'style'> & { col?: string; style?: Css }): React.ReactElement {
  const { className, style, ...rest } = step;
  return <S as="span" {...rest} className={join('sv-tg', className)} style={css({ '--sv-c': col, ...style })}>{children}</S>;
}

/** His `av(letter, colour)`. */
export function Av({ l, colour, style }: { l: React.ReactNode; colour: string; style?: Css }): React.ReactElement {
  return <span className="sv-av" style={{ background: colour, ...style }}>{l}</span>;
}

/** His `lb(text)`: the small spaced capitals over a block. */
export function Lb({ children, style }: { children: React.ReactNode; style?: Css }): React.ReactElement {
  return <span className="sv-lb" style={style}>{children}</span>;
}

/** His drawn button: dark, light (`l`) or in a colour (`c1`). It is a picture of a button, so it is not one. */
export function Btn({ tone, colour, children, ...step }: Omit<StepProps, 'style'> & { tone?: 'l' | 'c1'; colour?: string; style?: Css }): React.ReactElement {
  const { className, style, ...rest } = step;
  return (
    <S as="span" {...rest} className={join('sv-btn', tone === undefined ? null : `sv-${tone}`, className)}
      style={colour === undefined ? style : css({ '--sv-c': colour, ...style })}>{children}</S>
  );
}

/** His round green tick. */
export function Tick({ s, style }: { s?: string; style?: Css }): React.ReactElement {
  return <S as="span" className="sv-tick" s={s} style={style}><Ik n="ck" /></S>;
}

/** His `sw1`: a round colour swatch. */
export function Sw({ colour, size, style, ...step }: Omit<StepProps, 'style' | 'children'> & { colour: string; size?: number; style?: Css }): React.ReactElement {
  const { className, ...rest } = step;
  return <S as="i" {...rest} className={join('sv-sw1', className)} style={{ background: colour, ...(size === undefined ? {} : { width: size, height: size }), ...style }} />;
}

/** Where his picture stood: a tile in a colour, with an icon and, if given, a caption. */
export function Tile({ colour, icon = 'shirt', height, width, label, style, ...step }: Omit<StepProps, 'style' | 'children'> & {
  colour: string; icon?: StudioIconName; height: number; width?: number; label?: string; style?: Css;
}): React.ReactElement {
  const { className, ...rest } = step;
  return (
    <S as="i" {...rest} className={join('sv-dmx-tile', className)}
      style={css({ '--sv-c': colour, height, ...(width === undefined ? {} : { width, flex: 'none' }), ...style })}>
      <StudioIcon n={icon} s={Math.round(Math.min(44, Math.max(14, height * 0.32)))} sw={1.6} />
      {label === undefined ? null : <small>{label}</small>}
    </S>
  );
}

/** His drawn pattern swatches (embroideries, prints): a CSS drawing, not a picture. */
export function Pattern({ bg, size }: { bg: string; size?: string }): React.ReactElement {
  return <i className="sv-dmx-pat" style={{ background: bg, ...(size === undefined ? {} : { backgroundSize: size }) }} />;
}

/** His text that types itself in when its step comes (`data-t`), and is simply there under less motion. */
export function Typed({ at, text, className, style }: { at: number; text: string; className?: string; style?: Css }): React.ReactElement {
  const { k, still } = useContext(StepContext);
  const active = k === at && !still;
  const [typed, setTyped] = useState<{ run: boolean; n: number }>({ run: false, n: 0 });
  useEffect(() => {
    if (!active) { setTyped({ run: false, n: 0 }); return; }
    setTyped({ run: true, n: 0 });
    const per = Math.max(18, Math.min(60, 1500 / Math.max(1, text.length)));
    const t = window.setInterval(() => setTyped((p) => {
      const n = Math.min(text.length, p.n + 1);
      if (n >= text.length) window.clearInterval(t);
      return { run: true, n };
    }), per);
    return () => window.clearInterval(t);
  }, [active, text]);
  const shown = k < at ? '' : active ? (typed.run ? text.slice(0, typed.n) : '') : text;
  return <span className={join('sv-ty', active && 'sv-typing', className)} style={style}>{shown}</span>;
}

const grouped = (v: number, dec: number): string =>
  v.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** His counter (`data-n`): from `from` to `to` when its step comes; at `to` after it, at `from` before it. */
export function Count({ at, to, from = 0, pre = '', suf = '', dec = 0, className = 'sv-big', style }: {
  at: number; to: number; from?: number; pre?: string; suf?: string; dec?: number; className?: string; style?: Css;
}): React.ReactElement {
  const { k, still } = useContext(StepContext);
  const active = k === at && !still;
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (!active) { setValue(null); return; }
    const t0 = performance.now();
    let frame = 0;
    const tick = (t: number): void => {
      const p = Math.min(1, (t - t0) / 1200);
      setValue(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, from, to]);
  const shown = k < at ? from : active ? (value ?? from) : to;
  return <b className={className} style={style}>{pre}{grouped(shown, dec)}{suf}</b>;
}

/* His `IK` icons, path for path (his circle and rounded rectangle written as paths). Data, so nothing is drawn until used. */
const ICONS = {
  play: ['M7 4l13 8-13 8z'],
  pause: ['M8 5v14M16 5v14'],
  prev: ['M15 5l-7 7 7 7'],
  next: ['M9 5l7 7-7 7'],
  ck: ['M5 12.5l4.5 4.5L19 7.5'],
  heart: ['M12 20s-7-4.6-9-9a5 5 0 019-3 5 5 0 019 3c-2 4.4-9 9-9 9z'],
  pin: ['M12 21v-7M8 3h8l-1 6 3 4H6l3-4z'],
  send: ['M4 12l16-8-6 16-3-7z'],
  plus: ['M12 5v14M5 12h14'],
  search: ['M17.5 11a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0z', 'M16 16l5 5'],
  mic: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M5 11a7 7 0 0014 0M12 18v3'],
  doc: ['M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z', 'M14 3v5h5'],
  bookmark: ['M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'],
} as const satisfies Record<string, readonly string[]>;
const SIZE: Partial<Record<keyof typeof ICONS, number>> = { ck: 12, heart: 16, pin: 16, bookmark: 14 };

/** His `IK` icons. */
export function Ik({ n, s }: { n: keyof typeof ICONS; s?: number }): React.ReactElement {
  const z = s ?? SIZE[n] ?? 14;
  return (
    <svg width={z} height={z} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[n].map((d) => <path key={d} d={d} fill={n === 'play' ? 'currentColor' : undefined} />)}
    </svg>
  );
}

/** A tiny scene row (his `SCr`): a swatch, "Sc N · place", its time, and what sits on its right. */
export function SceneRow({ n, place, time, swatch, right, style }: {
  n: string; place: string; time: string; swatch: string; right?: React.ReactNode; style?: Css;
}): React.ReactElement {
  return (
    <div className="sv-row sv-dmx-sr" style={style}>
      <i className="sv-sw1" style={{ background: swatch, width: 22, height: 22, borderRadius: 7 }} />
      <span className="sv-h sv-fx" style={{ fontSize: 11.5 }}>Sc {n} · {place}<span className="sv-sm" style={{ display: 'block' }}>{time}</span></span>
      {right}
    </div>
  );
}

/** His sample production's scenes (his `SCN`), coloured by time of day as the contact sheet colours a card. */
export const SAMPLE_SCENES = [
  { n: '1', ie: 'INT', place: 'War room', time: 'Night', cast: ['VIKTORIA', 'ORLOV'] },
  { n: '4', ie: 'EXT', place: 'Frozen river', time: 'Dawn', cast: ['VIKTORIA', 'ANYA', 'ORLOV'] },
  { n: '9', ie: 'INT', place: 'Ballroom', time: 'Night', cast: ['VIKTORIA', 'ANYA', 'GALA'] },
  { n: '12', ie: 'EXT', place: 'Railway yard', time: 'Day', cast: ['ORLOV', 'ANYA'] },
  { n: '15', ie: 'INT', place: 'Hospital ward', time: 'Night', cast: ['ANYA', 'DOCTOR'] },
  { n: '21', ie: 'EXT', place: 'Village square', time: 'Dusk', cast: ['VIKTORIA', 'ANYA', 'GALA'] },
] as const;
export const TIME_SWATCH: Readonly<Record<string, string>> = { Night: '#2a2d33', Dawn: '#9fb4c8', Day: '#c9a97a', Dusk: '#c2410c' };
