/**
 * LINEART — the design's own line drawings, as named SVGs in token colours.
 *
 * Used for every image fallback and every empty state: where a picture would go
 * and there is none, a drawing of the kind of thing that belongs there, never a
 * stock photograph. The measurement drawings are redrawn from the design's
 * glossary (preview17.html 9936–10012); the garments are simple outlines in the
 * same stroke.
 *
 * Decorative: `aria-hidden`. Whatever the drawing illustrates is said in text
 * beside it.
 */

const DRAWINGS: Record<string, React.ReactNode> = {
  // ── measurement glossary (design 9936–10012) ──
  chest: (
    <>
      <path d="M40 20 L40 90 M120 20 L120 90" />
      <ellipse cx="80" cy="42" rx="42" ry="18" strokeDasharray="4 3" />
      <line x1="38" y1="42" x2="122" y2="42" strokeWidth="2" />
      <circle cx="38" cy="42" r="3" fill="currentColor" />
      <circle cx="122" cy="42" r="3" fill="currentColor" />
    </>
  ),
  waist: (
    <>
      <path d="M45 10 L40 50 L50 90 M115 10 L120 50 L110 90" />
      <ellipse cx="80" cy="50" rx="35" ry="13" strokeDasharray="4 3" />
      <line x1="45" y1="50" x2="115" y2="50" strokeWidth="2" />
      <circle cx="45" cy="50" r="3" fill="currentColor" />
      <circle cx="115" cy="50" r="3" fill="currentColor" />
    </>
  ),
  sleeve: (
    <>
      <path d="M80 15 L80 50" />
      <path d="M80 30 L130 70 L135 80" strokeWidth="2" />
      <circle cx="80" cy="30" r="3" fill="currentColor" />
      <circle cx="135" cy="80" r="3" fill="currentColor" />
    </>
  ),
  inseam: (
    <>
      <path d="M65 20 L60 50 L55 92 M95 20 L100 50 L105 92" />
      <line x1="80" y1="50" x2="80" y2="92" strokeWidth="2" />
      <circle cx="80" cy="50" r="3" fill="currentColor" />
      <circle cx="80" cy="92" r="3" fill="currentColor" />
    </>
  ),
  shoulder: (
    <>
      <circle cx="80" cy="22" r="10" />
      <path d="M55 38 L105 38" strokeWidth="2" />
      <circle cx="55" cy="38" r="3" fill="currentColor" />
      <circle cx="105" cy="38" r="3" fill="currentColor" />
      <path d="M55 38 L60 80 M105 38 L100 80" />
    </>
  ),
  hip: (
    <>
      <path d="M40 15 L35 50 L45 92 M120 15 L125 50 L115 92" />
      <ellipse cx="80" cy="60" rx="48" ry="16" strokeDasharray="4 3" />
      <line x1="32" y1="60" x2="128" y2="60" strokeWidth="2" />
      <circle cx="32" cy="60" r="3" fill="currentColor" />
      <circle cx="128" cy="60" r="3" fill="currentColor" />
    </>
  ),
  // ── garments, for catalogue pieces, patterns and empty states ──
  coat: <path d="M62 14 L80 24 L98 14 L122 26 L130 90 L104 92 L100 46 L100 92 L60 92 L60 46 L56 92 L30 90 L38 26 Z M80 24 L80 92" />,
  jacket: <path d="M64 16 L80 26 L96 16 L120 28 L126 74 L104 76 L100 48 L100 84 L60 84 L60 48 L56 76 L34 74 L40 28 Z M80 26 L80 84" />,
  shirt: <path d="M62 16 L80 22 L98 16 L124 30 L114 46 L102 40 L102 88 L58 88 L58 40 L46 46 L36 30 Z M72 18 L80 30 L88 18" />,
  trouser: <path d="M58 12 L102 12 L106 92 L86 92 L80 40 L74 92 L54 92 Z M58 20 L102 20" />,
  skirt: <path d="M62 16 L98 16 L118 88 L42 88 Z M62 24 L98 24" />,
  dress: <path d="M68 10 L80 18 L92 10 L98 40 L118 90 L42 90 L62 40 Z M66 40 L94 40" />,
  vest: <path d="M64 14 L80 30 L96 14 L108 22 L108 88 L84 88 L80 60 L76 88 L52 88 L52 22 Z" />,
  cape: <path d="M70 14 L90 14 L124 88 L36 88 Z M70 14 Q80 24 90 14" />,
  blouse: <path d="M64 18 Q80 30 96 18 L122 32 L112 50 L102 44 L104 80 Q80 90 56 80 L58 44 L48 50 L38 32 Z" />,
  kurta: <path d="M66 12 L80 20 L94 12 L118 24 L112 40 L104 36 L106 92 L54 92 L56 36 L48 40 L42 24 Z M80 20 L80 48" />,
  garment: <path d="M66 18 L80 26 L94 18 L116 30 L108 46 L100 42 L100 88 L60 88 L60 42 L52 46 L44 30 Z" />,
  // ── things that are not garments ──
  workshop: <path d="M30 88 L30 40 L80 16 L130 40 L130 88 Z M60 88 L60 58 L100 58 L100 88 M30 40 L130 40" />,
  document: <path d="M52 12 L96 12 L112 28 L112 90 L52 90 Z M96 12 L96 28 L112 28 M64 46 L100 46 M64 58 L100 58 M64 70 L88 70" />,
  pin: <path d="M80 14 C62 14 54 28 54 40 C54 58 80 88 80 88 C80 88 106 58 106 40 C106 28 98 14 80 14 Z M80 32 a8 8 0 1 0 0.01 0" />,
};

export const LINE_ART_NAMES = Object.keys(DRAWINGS);

export function LineArt({ name, label }: {
  name: string;
  /** Not rendered; tests and readers of the DOM can tell which drawing it is. */
  label?: string;
}): React.ReactElement {
  return (
    <svg
      className="lineart"
      viewBox="0 0 160 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-lineart={name in DRAWINGS ? name : 'garment'}
      data-label={label}
    >
      {DRAWINGS[name] ?? DRAWINGS['garment']}
    </svg>
  );
}
