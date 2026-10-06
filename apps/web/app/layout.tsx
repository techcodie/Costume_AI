import type { Metadata } from 'next';

import './globals.css';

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
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400;6..96,500&family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        {/*
          ══ THE THEME, SET BEFORE THE BODY PAINTS ══

          A RAW INLINE SCRIPT IN <head>, NOT next/script.

          This was a `<Script strategy="beforeInteractive">` placed in <body>,
          and it did not beat first paint. Measured, by polling
          documentElement's data-theme through three kinds of navigation:

            soft nav (sidebar Link)   ["funky"]           no flash
            hard nav / deep link      ["NONE","funky"]    FLASHED
            reload                    ["NONE","funky"]    FLASHED

          So clicking between features was always fine — React keeps <html>
          across a soft navigation. The flash was on RELOAD, DEEP LINK and
          first visit: the three ways somebody actually arrives at a URL, and
          the three that make the product look like it is still the old design.

          A classic script tag in <head> is parser-blocking: the browser runs
          it before it has constructed, let alone painted, any of <body>. That
          is the whole no-flash technique and it is why this is not a
          framework helper.

          IT FAILS CLOSED. Any throw — storage disabled, private browsing, an
          unexpected value — leaves the attribute unset, which IS the default
          theme. A broken read can only ever give somebody the design that
          shipped.
        */}
        <script
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('costume-theme');"
              + "if(t&&t!=='paper'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}",
          }}
        />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
