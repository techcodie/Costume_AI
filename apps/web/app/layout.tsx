import type { Metadata } from 'next';
import Script from 'next/script';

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // D3: the prototype theme is the default, rendered by the server so there is no flash.
    <html lang="en" data-theme="prototype">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400;6..96,500&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {/*
          THE THEME, SET BEFORE FIRST PAINT (mechanism from web/theme-funky, c0eb5c6).
          The server renders the default; this synchronous script removes it
          before the body paints when the person chose today's look in
          Settings. It FAILS CLOSED to the default: any throw leaves the
          attribute the server rendered.
        */}
        <Script id="theme-preload" strategy="beforeInteractive">
          {`try{if(localStorage.getItem('costume-theme')==='paper'){document.documentElement.removeAttribute('data-theme')}}catch(e){}`}
        </Script>
        {children}
      </body>
    </html>
  );
}
