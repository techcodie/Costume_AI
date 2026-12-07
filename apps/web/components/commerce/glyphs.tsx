/**
 * The few marks his commerce pages draw that are not in his stroke set (lib/studio-icons.ts): the map pin and
 * the Instagram, Facebook and YouTube marks his seller block prints (`PIN`, `IGI`, `FBI`, `YTI`), and the stroke
 * glyphs his boards and plan use (bin, back, link, enlarge, download, layout, document). Drawn as his file draws them.
 */
import { StudioIcon } from '../studio/StudioIcon';
import type { StudioIconName } from '../../lib/studio-icons';

export function PinMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7z" fill="#EA4335" /><circle cx="12" cy="9" r="2.6" fill="#fff" />
    </svg>
  );
}

export function InstagramMark({ id = 'igg' }: { id?: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#feda75" /><stop offset=".35" stopColor="#fa7e1e" /><stop offset=".6" stopColor="#d62976" />
          <stop offset=".85" stopColor="#962fbf" /><stop offset="1" stopColor="#4f5bd5" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="none" stroke={`url(#${id})`} strokeWidth="2.2" />
      <circle cx="12" cy="12" r="4.3" fill="none" stroke={`url(#${id})`} strokeWidth="2.2" /><circle cx="17.6" cy="6.4" r="1.3" fill="#d62976" />
    </svg>
  );
}

export function FacebookMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#1877F2" />
      <path d="M13.3 20v-7h2.3l.4-2.8h-2.7V8.4c0-.8.2-1.4 1.4-1.4H16V4.5c-.2 0-1.1-.1-2.1-.1-2.1 0-3.5 1.3-3.5 3.6v2.2H8v2.8h2.4v7z" fill="#fff" />
    </svg>
  );
}

export function YouTubeMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0000" /><path d="M10 9l5 3-5 3z" fill="#fff" />
    </svg>
  );
}

const STROKES = {
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
  back: ['M15 18l-6-6 6-6'],
  link: ['M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7', 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'],
  expand: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  download: ['M12 3v12', 'M7 11l5 5 5-5', 'M5 21h14'],
  layout: ['M3 3h18v18H3z', 'M3 9h18', 'M9 21V9'],
  doc: ['M6 2h9l5 5v15H6z', 'M14 2v6h6', 'M9 13h7', 'M9 17h7'],
} as const;

/** One of his own stroke glyphs: his `ico(name, size, stroke)` for the names his stroke set does not carry. */
export function Glyph({ n, s = 14, sw = 2 }: { n: keyof typeof STROKES; s?: number; sw?: number }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {STROKES[n].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/**
 * His `ph(hue, icon, size)`: a picture's place when a piece has no photo — a tint and one of his line icons, never a
 * stock picture standing in for the piece. The hue comes from the thing's own id, so it does not move when lists reorder.
 */
export function PicturePlace({ seed, icon, size = 54, big = false }: { seed: string; icon: StudioIconName; size?: number; big?: boolean }): React.ReactElement {
  let h = 7;
  for (const c of seed) h = (h * 33 + c.charCodeAt(0)) % 360;
  return (
    <span className={`sv-sh-ph${big ? ' sv-big' : ''}`} style={{ background: `linear-gradient(150deg,hsl(${h} 55% 90%),hsl(${(h + 40) % 360} 48% 76%))` }}>
      <i className="sv-sh-pt" />
      <b style={{ color: `hsl(${h} 38% 30%)` }}><StudioIcon n={icon} s={size} sw={1.2} /></b>
    </span>
  );
}
