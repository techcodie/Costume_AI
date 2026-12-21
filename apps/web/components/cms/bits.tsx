/**
 * The teacher's small pieces, as he draws them: the status chip, the initials
 * avatar, the name cell, the label/value grid, the mini figures, the switch,
 * and the tab row. Markup and classes are his (app/cms.css, `cms-` prefix).
 */
import type { CSSProperties, ReactNode } from 'react';

import { avAt, chipClass, cx, hue, initials } from './format';
import { Icon } from './icons';

export function Chip({ t, tone }: { t: string; tone?: 'g' | 'a' | 'r' | 'b' | 'v' | 't' | 'p' }): React.ReactElement {
  return <span className={cx(tone === undefined ? chipClass(t) : `chip ch-${tone}`)}>{t}</span>;
}

/** His `av(n, sz)`: initials on a colour picked from the name, in the shade white initials can be read on. */
export function Av({ n, sz }: { n: string; sz?: number }): React.ReactElement {
  const style: CSSProperties = { background: avAt(hue(n)) };
  if (sz !== undefined) { style.width = sz; style.height = sz; }
  return <span className={cx('mi')} style={style} aria-hidden="true">{initials(n)}</span>;
}

/** His `nm(n, s)`: avatar, bold name, small line under it. In a table a very long name stops at three lines; its title holds all of it. */
export function Nm({ n, s }: { n: string; s?: ReactNode }): React.ReactElement {
  return <div className={cx('nm')}><Av n={n} /><div><b title={n}>{n}</b><small>{s ?? ''}</small></div></div>;
}

/** His `th(t, tint)`: the tinted square with an image glyph, where a picture would go. */
export function Thumb({ tint }: { tint?: string }): React.ReactElement {
  return (
    <div style={{ width: 38, height: 38, borderRadius: 10, background: `linear-gradient(135deg,${tint ?? '#e8e0ff'},#fff)`, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.06)', display: 'grid', placeItems: 'center', color: '#6a4fd0', flex: 'none', overflow: 'hidden' }}>
      <Icon n="image" s={16} />
    </div>
  );
}

/** His `nmt(n, s, tint, img)`: the picture (or the tinted square), then name and line. */
export function Nmt({ n, s, tint, img }: { n: string; s?: ReactNode; tint?: string; img?: string | null }): React.ReactElement {
  return (
    <div className={cx('nm')}>
      {img ? <img src={img} alt="" style={{ width: 38, height: 38, borderRadius: 10, objectFit: 'cover' }} /> : <Thumb tint={tint} />}
      <div><b>{n}</b><small>{s ?? ''}</small></div>
    </div>
  );
}

/** His `kv(a)`: label over value, two to a row. */
export function Kv({ a }: { a: [string, ReactNode][] }): React.ReactElement {
  return (
    <div className={cx('g2')} style={{ gap: '8px 12px' }}>
      {a.map(([l, v]) => <div key={l} className={cx('li')} style={{ display: 'block' }}><small>{l}</small><b>{v}</b></div>)}
    </div>
  );
}

/** His `mini(a)`: three small figures over a drawer. */
export function Mini({ a }: { a: [string, ReactNode][] }): React.ReactElement {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 12 }}>
      {a.map(([l, v]) => (
        <div key={l} className={cx('card')} style={{ padding: '10px 12px', boxShadow: 'inset 0 0 0 1px var(--cms-ln)' }}>
          <small className={cx('sub')}>{l}</small><b style={{ display: 'block', font: '700 22px var(--cms-fh)' }}>{v}</b>
        </div>
      ))}
    </div>
  );
}

/** His switch. `label` is for a screen reader; he draws none. */
export function Sw({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }): React.ReactElement {
  return (
    <label className={cx('sw')}>
      <input type="checkbox" checked={on} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  );
}

export interface TabDef { k: string; l: string; n?: number | string }

/** His tab row: the active one tinted, a count after the label where he shows one. */
export function Tabs({ tabs, cur, onPick, style }: { tabs: TabDef[]; cur: string; onPick: (k: string) => void; style?: CSSProperties }): React.ReactElement {
  return (
    <div className={cx('tabs')} role="tablist" style={style}>
      {tabs.map((t) => (
        <button key={t.k} type="button" role="tab" aria-selected={t.k === cur} className={t.k === cur ? cx('on') : ''} onClick={() => onPick(t.k)} data-tab={t.k}>
          {t.l}{t.n !== undefined ? <em>{t.n}</em> : null}
        </button>
      ))}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }): React.ReactElement {
  return <p className={cx('note')}>{children}</p>;
}

export function Empty({ children }: { children: ReactNode }): React.ReactElement {
  return <div className={cx('empty')}>{children}</div>;
}

/** A button in his classes: `c` is his modifier list ('g sm', 'ok', 'no sm', 'vi'). */
export function Btn({ c = 'g', i, children, onClick, disabled, title, testId, type = 'button', style }: {
  c?: string; i?: string; children?: ReactNode; onClick?: () => void; disabled?: boolean; title?: string; testId?: string; type?: 'button' | 'submit'; style?: CSSProperties;
}): React.ReactElement {
  return (
    <button type={type} className={cx(`btn ${c}`)} onClick={onClick} disabled={disabled} title={title} data-testid={testId} style={style}>
      {i !== undefined ? <Icon n={i} s={13} /> : null}{children}
    </button>
  );
}
