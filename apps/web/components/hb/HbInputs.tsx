'use client';

/**
 * His inputs (`inp`, `sel`), for a page whose every figure the server computes.
 *
 * His file recomputes on every keystroke. Here an input keeps its own text
 * while it has focus and SAVES on Enter or when focus leaves; the answer is
 * the recomputed workspace, which the page then shows. So a reply arriving
 * mid-word never rewrites what is being typed, and a row's identity is its id,
 * never the text in it (CLAUDE.md, the third shape).
 */
import { useEffect, useRef, useState } from 'react';

interface Common {
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  label: string;
  testid?: string;
  placeholder?: string;
}

/** A number shown in display units (rupees, percent) and saved in the API's (paise, basis points) — `scale` apart. */
export function NumIn({ value, onCommit, scale = 1, nullable = false, min = 0, max, step, ...c }: Common & {
  value: number | null; onCommit: (v: number | null) => void; scale?: number; nullable?: boolean; min?: number; max?: number; step?: number;
}): React.ReactElement {
  const shown = (v: number | null): string => (v === null ? '' : String(Math.round((v / scale) * 100) / 100));
  const [text, setText] = useState(shown(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(shown(value)); }, [value, scale]);
  const commit = (): void => {
    const t = text.trim().replace(/,/g, '');
    if (t === '') {
      if (nullable && value !== null) onCommit(null);
      else setText(shown(value));
      return;
    }
    const n = Number(t);
    if (!Number.isFinite(n) || n < min || (max !== undefined && n > max) || (step !== undefined && Math.round(n / step) * step !== n)) {
      setText(shown(value));
      return;
    }
    const next = Math.round(n * scale);
    if (next !== value) onCommit(next);
  };
  return (
    <input className={`hb-in hb-n${c.className === undefined ? '' : ` ${c.className}`}`} style={c.style} inputMode="decimal" value={text} disabled={c.disabled}
      aria-label={c.label} placeholder={c.placeholder} data-testid={c.testid}
      onFocus={() => { focused.current = true; }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { focused.current = false; commit(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(shown(value)); } }} />
  );
}

/** Text, saved the same way; blank saves null where `nullable`, otherwise is refused back to what was there. */
export function TextIn({ value, onCommit, nullable = false, max = 200, ...c }: Common & {
  value: string | null; onCommit: (v: string | null) => void; nullable?: boolean; max?: number;
}): React.ReactElement {
  const [text, setText] = useState(value ?? '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value ?? ''); }, [value]);
  const commit = (): void => {
    const t = text.trim();
    if (t === '' && !nullable) { setText(value ?? ''); return; }
    const next = t === '' ? null : t.slice(0, max);
    if (next !== value) onCommit(next);
  };
  return (
    <input className={`hb-in${c.className === undefined ? '' : ` ${c.className}`}`} style={c.style} value={text} disabled={c.disabled}
      aria-label={c.label} placeholder={c.placeholder} data-testid={c.testid} maxLength={max}
      onFocus={() => { focused.current = true; }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { focused.current = false; commit(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); if (e.key === 'Escape') setText(value ?? ''); }} />
  );
}

/** His `sel`: saves as soon as a choice is made. */
export function SelectIn<T extends string>({ value, options, onCommit, ...c }: Common & {
  value: T; options: readonly (readonly [T, string])[]; onCommit: (v: T) => void;
}): React.ReactElement {
  return (
    <select className={`hb-in${c.className === undefined ? '' : ` ${c.className}`}`} style={c.style} value={value} disabled={c.disabled}
      aria-label={c.label} data-testid={c.testid} onChange={(e) => onCommit(e.target.value as T)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
