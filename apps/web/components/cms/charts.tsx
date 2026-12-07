/**
 * The teacher's charts, drawn the way his file draws them (inline SVG, his
 * sizes and colours): the KPI tile with its sparkline, the line chart, the
 * donut and the horizontal bars. Every value comes from the caller, and every
 * caller passes counts the server read — none of these invents a point.
 */
import { useId, type CSSProperties, type ReactNode } from 'react';

import { colAt, cx, fmt, sum } from './format';
import { Icon } from './icons';

export function Spark({ d, c }: { d: number[]; c: string }): React.ReactElement | null {
  if (d.length < 2) return null;
  const w = 90, h = 34, mx = Math.max(...d), mn = Math.min(...d), r = mx - mn || 1;
  const pts = d.map((v, i) => [i * (w / (d.length - 1)), h - 3 - ((v - mn) / r) * (h - 8)] as const);
  const line = pts.map((p) => p.join(',')).join('L');
  return (
    <svg className={cx('sp')} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={`M${line}L${w},${h}L0,${h}Z`} fill={c} opacity=".14" />
      <path d={`M${line}`} fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** His `kpi(l, v, d, k, ico, sp)`: label, big figure, a line under it, an icon, an optional sparkline. */
export function Kpi({ l, v, d, k, ico, sp, testId }: { l: string; v: ReactNode; d: ReactNode; k: string; ico: string; sp?: number[]; testId?: string }): React.ReactElement {
  const down = typeof d === 'string' && d.startsWith('-');
  return (
    <div className={cx('card kpi')} data-card style={{ '--cms-k': k } as CSSProperties} data-testid={testId}>
      <small>{l}</small><b data-testid={testId === undefined ? undefined : `${testId}-value`}>{v}</b><span className={down ? cx('dn') : cx('up')}>{d}</span>
      <div className={cx('ki')}><Icon n={ico} s={15} /></div>
      {sp !== undefined ? <Spark d={sp} c={k} /> : null}
    </div>
  );
}

export interface Series { n: string; c: string; d: number[] }

/** His `line(series, labels, o)`: gridlines, a gradient under each series, a tooltip per point. */
export function LineChart({ series, labels, h = 230 }: { series: Series[]; labels: (string | number)[]; h?: number }): React.ReactElement {
  const uid = useId().replace(/:/g, '');
  const W = 640, H = h, L = 40, B = 26, T = 12, Rr = 12;
  const all = series.flatMap((s) => s.d);
  const mx = Math.max(...all, 1) * 1.1;
  const span = Math.max(1, labels.length - 1);
  const x = (i: number): number => L + (i * (W - L - Rr)) / span;
  const y = (v: number): number => H - B - (v / mx) * (H - B - T);
  const step = Math.ceil(labels.length / 8) || 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={series.map((s) => s.n).join(', ')}>
      {[0, 1, 2, 3, 4].map((i) => {
        const v = (mx * i) / 4, yy = y(v);
        return (
          <g key={`g${i}`}>
            <line x1={L} x2={W - Rr} y1={yy} y2={yy} stroke="#eee9da" />
            <text x={L - 6} y={yy + 3} textAnchor="end">{v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : mx < 5 ? v.toFixed(1) : Math.round(v)}</text>
          </g>
        );
      })}
      {labels.map((l, i) => (i % step === 0 ? <text key={`l${i}`} x={x(i)} y={H - 8} textAnchor="middle">{l}</text> : null))}
      {series.map((s, k) => {
        const p = s.d.map((v, i) => [x(i), y(v)] as const);
        const pl = `M${p.map((a) => a.join(',')).join('L')}`;
        const gid = `lg${k}${uid}`;
        return (
          <g key={s.n}>
            <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.c} stopOpacity=".25" /><stop offset="1" stopColor={s.c} stopOpacity="0" /></linearGradient></defs>
            {p.length > 0 ? <path d={`${pl}L${x(s.d.length - 1)},${H - B}L${x(0)},${H - B}Z`} fill={`url(#${gid})`} /> : null}
            {p.length > 0 ? <path d={pl} fill="none" stroke={s.c} strokeWidth="2.2" strokeLinejoin="round" /> : null}
            {s.d.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="9" fill="transparent"><title>{`${s.n}: ${fmt(v)} · ${labels[i] ?? ''}`}</title></circle>)}
          </g>
        );
      })}
    </svg>
  );
}

export interface Part { l: string; v: number; c?: string }

/** His `donut(items, o)`: ring, total in the middle, legend beside it. */
export function Donut({ items, u = 'total', s = 140, pctLegend, centre }: { items: Part[]; u?: string; s?: number; pctLegend?: boolean; centre?: string }): React.ReactElement {
  const total = sum(items, (i) => i.v);
  const t = total || 1, r = 52, sw = 18, C = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className={cx('row')} style={{ gap: 16, alignItems: 'center' }}>
      <svg viewBox="0 0 140 140" width={s} height={s} style={{ flex: 'none' }} role="img" aria-label={`${centre ?? fmt(total)} ${u}`}>
        {items.map((i, k) => {
          const len = (i.v / t) * C;
          const el = <circle key={`${k}:${i.l}`} r={r} cx="70" cy="70" fill="none" stroke={i.c ?? colAt(k)} strokeWidth={sw} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)"><title>{`${i.l}: ${fmt(i.v)}`}</title></circle>;
          off += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" style={{ font: '700 22px var(--cms-fh)', fill: '#1d1b16' }}>{centre ?? fmt(total)}</text>
        <text x="70" y="84" textAnchor="middle">{u}</text>
      </svg>
      <div className={cx('lst')} style={{ flex: 1, gap: 5 }}>
        {items.map((i, k) => (
          <div key={`${k}:${i.l}`} className={cx('row')} style={{ font: '600 11.5px var(--cms-fb)' }}>
            <i style={{ width: 9, height: 9, borderRadius: 3, background: i.c ?? colAt(k) }} />{i.l}<span className={cx('sp')} />
            <span className={cx('mono')}>{pctLegend ? `${Math.round((i.v / t) * 100)}%` : fmt(i.v)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** His `hbars(items, o)`: a label, a bar against the longest, the figure. */
export function HBars({ items, f }: { items: Part[]; f?: (v: number) => string }): React.ReactElement {
  const mx = Math.max(...items.map((i) => i.v), 1);
  return (
    <div className={cx('hz')}>
      {items.map((i, k) => {
        const c = i.c ?? colAt(k);
        return (
          <div key={`${k}:${i.l}`}>
            <span style={{ font: '600 12px var(--cms-fb)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.l}</span>
            <div className={cx('bar')}><i style={{ width: `${(i.v / mx) * 100}%`, background: `linear-gradient(90deg,${c},color-mix(in srgb,${c} 55%,#fff))` }} /></div>
            <span>{f ? f(i.v) : fmt(i.v)}</span>
          </div>
        );
      })}
    </div>
  );
}
