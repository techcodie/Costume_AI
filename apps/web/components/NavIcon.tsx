/**
 * ONE ICON SET, DRAWN HERE.
 *
 * The sidebar used Unicode glyphs (▦ ▣ ▧ …). They render in whatever font the
 * platform falls back to, at whatever weight that font has, so the rail looked
 * like three typefaces at once. These are inline SVG on a 24-unit grid with one
 * stroke width, drawn at 16px or 20px, coloured by `currentColor` so the nav's
 * own text colours apply. No icon library: twenty-odd paths do not need one.
 *
 * Decorative everywhere they are used — the label beside them, or a tooltip
 * and `aria-label` on the control, carries the meaning — so they are always
 * `aria-hidden`.
 */

const PATHS: Record<string, string> = {
  dashboard: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  scene: 'M3 8h18v12H3zM3 8l2.5-4h4L7 8m4.5 0L14 4h4l-2.5 4',
  characters: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  cast: 'M9 10a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 4.5a3 3 0 010 5.5M18 14.8c1.8.7 3 2.4 3 5.2',
  costume: 'M12 6a2 2 0 112-2M12 6v2L3 15h18l-9-7M5 15v5h14v-5',
  sizes: 'M3 16l13-13 5 5-13 13zM7 12l2 2M10 9l2 2M13 6l2 2',
  /* Update 5, Prompt 13f: Size Universe — a globe, as the HTML's 🌐. */
  'size-universe': 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9M12 3c-2.5 2.4-3.8 5.4-3.8 9s1.3 6.6 3.8 9',
  moodboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  embroidery: 'M20 4L8 16M17 3.5l3.5 3.5M8 16l-3 5-1-1 5-3M6 9c-2 2-2 5 0 7',
  'design-requests': 'M4 20l4-1 11-11-3-3L5 16zM14 7l3 3',
  budget: 'M6 4h12M6 9h12M6 4c5 0 7 2 7 5s-2 5-7 5h2l8 7',
  vendors: 'M6 7a3 3 0 100-.01M6 17a3 3 0 100 .01M8.5 8.5L20 19M8.5 15.5L20 5',
  breakdown: 'M7 8V3h10v5M7 17H4v-9h16v9h-3M7 14h10v7H7z',
  reports: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
  history: 'M3 12a9 9 0 109-9 9 9 0 00-7 3.3M3 3v4h4M12 7v5l3 2',
  projects: 'M3 6h6l2 2h10v12H3z',
  houses: 'M4 21V5l8-2v18M12 9h8v12M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2M2 21h20',
  content: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01',
  settings: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  merchandise: 'M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 01-8 0z',
  marketplace: 'M3 9l2-5h14l2 5M3 9v11h18V9M3 9h18M9 20v-6h6v6',
  // The design's remaining sidebar items and workspaces (prototype parity)
  'content-studio': 'M4 19V5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 002 2h13M8 7h7M8 11h5',
  'budget-overview': 'M3 20h18M6 16V10M11 16V6M16 16v-4M21 16V8',
  'report-library': 'M4 4h6v16H4zM14 4h6v16h-6zM6 8h2M16 8h2M6 12h2M16 12h2',
  designer: 'M12 3a9 9 0 100 18c1 0 1.5-.7 1.5-1.5 0-1.2-1-1.5-1-2.5s.5-2 2-2h2a4.5 4.5 0 004.5-4.5C21 6.6 17 3 12 3zM7.5 11h.01M10 7.5h.01M15 7.5h.01',
  'graphic-designers': 'M12 19l7-7-3-3-7 7-1 4zM14 7l3 3M3 21h6',
  // Students workspace
  students: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  'student-assignments': 'M9 4h6v3H9zM6 5H4v16h16V5h-2M8 12h8M8 16h5',
  'student-scene': 'M3 8h18v12H3zM3 8l2.5-4h4L7 8m4.5 0L14 4h4l-2.5 4',
  'student-library': 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 2 15.5-3.5 1z',
  'student-moodboards': 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  'student-measurements': 'M3 16l13-13 5 5-13 13zM7 12l2 2M10 9l2 2M13 6l2 2',
  'student-costume': 'M12 6a2 2 0 112-2M12 6v2L3 15h18l-9-7M5 15v5h14v-5',
  'student-embroidery': 'M20 4L8 16M17 3.5l3.5 3.5M8 16l-3 5-1-1 5-3M6 9c-2 2-2 5 0 7',
  'student-merchandise': 'M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 01-8 0z',
  'student-glossary': 'M4 4h7a2 2 0 012 2v14a2 2 0 00-2-2H4zM20 4h-7a2 2 0 00-2 2v14a2 2 0 012-2h7z',
  'student-design-requests': 'M4 20l4-1 11-11-3-3L5 16zM14 7l3 3',
  'student-feedback': 'M4 4h16v12H9l-5 4z',
  'student-budgeting': 'M12 3v18M16 7H10a2.5 2.5 0 000 5h4a2.5 2.5 0 010 5H8',
  'student-patterns': 'M4 4h16v16H4zM4 12h16M12 4v16',
  'student-prints': 'M4 4h16v16H4zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01',
  'student-styles': 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z',
  'student-closet': 'M5 3h14v18H5zM12 3v18M9.5 11v2M14.5 11v2',
  'student-community': 'M8 11a3 3 0 100-6 3 3 0 000 6zM16 11a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5',
  'student-chat': 'M4 5h16v10H8l-4 4z',
  /* preview36 layer 29: two speech bubbles, a group talking. */
  discussion: 'M3 5h13v9H8l-5 4zM8 9h4M19 9h2v10l-4-3h-7',
  /* preview36's Image workspace: a picture with a marker dropped on it. */
  'image-workspace': 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9.5a1.5 1.5 0 100-.01',
  /* preview36's Video transcription: a player, and the lines written under it. */
  transcription: 'M3 4h18v11H3zM10 7.5v4l3.5-2zM5 18h14M5 21h9',
  'student-laws': 'M12 3v18M5 7h14M7 7l-3 7h6zM17 7l-3 7h6zM8 21h8',
  // Controls
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M6 6l12 12M18 6L6 18',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01',
  chevron: 'M9 6l6 6-6 6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  check: 'M5 12l5 5L20 7',
  plus: 'M12 5v14M5 12h14',
  share: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  /* preview25: Designer House's sidebar groups and the Menu bar (Update 3). */
  'tailor-requests': 'M3 13l3-8h12l3 8v6H3zM3 13h5l1.5 2.5h5L16 13h5',
  billing: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  couriers: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 100-.01M17 19a2 2 0 100-.01',
  inventory: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  patterns: 'M4 4h16v16H4zM4 12h16M12 4v16',
  people: 'M8 11a3 3 0 100-6 3 3 0 000 6zM16 11a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5',
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 2 15.5-3.5 1z',
  create: 'M4 20l4-1 11-11-3-3L5 16zM14 7l3 3',
  'dh-clients': 'M9 10a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 4.5a3 3 0 010 5.5M18 14.8c1.8.7 3 2.4 3 5.2',
  'dh-vendors': 'M3 21V9l6-4v4l6-4v4l6-4v16zM7 17h2M12 17h2M17 17h2',
  'dh-closet': 'M5 3h14v18H5zM12 3v18M9.5 11v2M14.5 11v2',
  'dh-brands': 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z',
  'dh-shops': 'M3 4h2l2.5 11h11l2-8H6.5M10 20h.01M17 20h.01',
  'dh-articles': 'M4 5h13v14H6a2 2 0 01-2-2zM17 9h3v8a2 2 0 01-2 2M8 9h5M8 13h5',
  'dh-glossary': 'M4 4h7a2 2 0 012 2v14a2 2 0 00-2-2H4zM20 4h-7a2 2 0 00-2 2v14a2 2 0 012-2h7z',
  'dh-moodboards': 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  'dh-made-to-measure': 'M3 16l13-13 5 5-13 13zM7 12l2 2M10 9l2 2M13 6l2 2',
  'dh-measurements': 'M3 16l13-13 5 5-13 13zM7 12l2 2M10 9l2 2M13 6l2 2',
  'dh-styling': 'M12 19l7-7-3-3-7 7-1 4zM14 7l3 3M3 21h6',
  'dh-tech-packs': 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  /* Update 5, Prompt 8: the portals, drawn with the pages they mirror. */
  'portal-house': 'M4 21V5l8-2v18M12 9h8v12M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2M2 21h20',
  'portal-cast': 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  'me-gallery': 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9.5a1.5 1.5 0 100-.01',
  'me-measurements': 'M3 16l13-13 5 5-13 13zM7 12l2 2M10 9l2 2M13 6l2 2',
  'me-moodboards': 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  'portal-reviews': 'M20 6L9 17l-5-5',
  /* Update 5, Prompt 12: customer care — the design's own headset (ensure36), an envelope, a phone, play. */
  care: 'M4 14v-2a8 8 0 0116 0v2M3 14.5A1.5 1.5 0 014.5 13h1A1.5 1.5 0 017 14.5v3A1.5 1.5 0 015.5 19h-1A1.5 1.5 0 013 17.5zM17 14.5a1.5 1.5 0 011.5-1.5h1a1.5 1.5 0 011.5 1.5v3a1.5 1.5 0 01-1.5 1.5h-1a1.5 1.5 0 01-1.5-1.5zM19 19c0 2-2 3-5 3',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  play: 'M8 5v14l11-7z',
};

/** A tailor account's Workshop group draws the desk's own icons (DeskNav) — preview36 completion.
 *  A freelancer's and crew's Home is the house (navigation as preview36). */
const ALIAS: Record<string, string> = {
  'tailor-desk': 'tailor-requests', 'desk-clientele': 'dh-clients', 'desk-gallery': 'library',
  'desk-vendors': 'dh-vendors', 'desk-proposals': 'reports', 'desk-team': 'people',
  'role-home': 'dashboard',
};

export function NavIcon({ name, size = 16 }: {
  name: string;
  size?: 16 | 20;
}): React.ReactElement {
  return (
    <svg
      className="navicon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name] ?? PATHS[ALIAS[name] ?? ''] ?? PATHS['reports']} />
    </svg>
  );
}
