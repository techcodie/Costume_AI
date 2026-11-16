import type { Metadata } from 'next';

import './globals.css';
/* The ease-of-use pass. Its own file, after globals.css — see its header. */
import './ux.css';
/* The prototype parity build's screens. Its own file — see its header. */
import './parity.css';

/*
 * The title said "Scene Generator" while the description one line below said
 * "Deterministic scene breakdown". Two spellings of one fact, disagreeing —
 * and the title is the one that reaches a browser tab, a bookmark and a shared
 * screenshot. The parser reads a breakdown out of a document; nothing here
 * generates one.
 */
export const metadata: Metadata = {
  title: 'CostumeAI Studio — Scene Breakdown',
  description: 'Deterministic scene breakdown for costume departments.',
};

/*
 * ONE LOOK, NO SWITCH. The approved design's values live in lib/tokens.ts and
 * the :root block of globals.css (Update 2, Prompt 2b). The theme attribute,
 * its pre-paint script and the Settings control that Prompt 13 added are gone:
 * a second look is a second thing to keep true on every screen.
 *
 * The fonts are the design's: Fraunces (with a true italic, for the emphasised
 * half of a page title), Inter, and JetBrains Mono for values.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;1,9..144,500&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
