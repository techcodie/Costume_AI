/**
 * Sir's icons for the Fashion Law Library, path for path from his file (`IP` and `I()`, 16 December 2026): a 24×24
 * stroke grid, drawn in the current colour, hidden from screen readers (the button around one says what it does).
 */

const PATHS = {
  book: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11',
  mark: 'M7 3h10v18l-5-4-5 4z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  dl: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  x: 'M6 6l12 12M18 6L6 18',
  l: 'M15 5l-7 7 7 7',
  r: 'M9 5l7 7-7 7',
  ck: 'M5 12l5 5 9-10',
  scale: 'M12 4v16M6 20h12M4 8h16M4 8l-2 7a3 3 0 006 0zM20 8l-2 7a3 3 0 006 0z',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  warn: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4',
  copy: 'M8 8h11v13H8zM5 16V3h11',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  menu: 'M4 7h16M4 12h16M4 17h16',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5a1 1 0 100-2',
  up: 'M12 20V9M7 13l5-5 5 5M5 4h14',
  stop: 'M7 7h10v10H7z',
  chev: 'M6 9l6 6 6-6',
  arr: 'M5 12h14M13 6l6 6-6 6',
} as const;

export type LawIconName = keyof typeof PATHS;

/** His `I(n, s = 16, w = 1.8)`. */
export function LawIcon({ n, s = 16, w = 1.8 }: { n: LawIconName; s?: number; w?: number }): React.ReactElement {
  return (
    <svg className="fl-i" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[n]} />
    </svg>
  );
}
