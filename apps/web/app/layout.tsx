import type { Metadata } from 'next';
import Script from 'next/script';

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
      </head>
      <body>
        {/*
          ══ THE THEME, SET BEFORE FIRST PAINT ══

          The choice lives in localStorage, which the SERVER cannot see. So the
          server renders the default, and anything that applied the stored
          choice on mount would paint the default first and swap after hydration
          — a visible flash of the wrong theme on every navigation.

          This script is synchronous and runs before the body is painted, so
          there is no frame in which the wrong theme is on screen.

          It is `beforeInteractive` rather than a `<script>` in `<head>`:
          Next.js hoists and dedupes it, and it is the documented way to run
          something ahead of hydration without fighting the framework.

          IT FAILS CLOSED. Any throw — storage disabled, private browsing, an
          unexpected value — leaves the attribute unset, which IS the default
          theme. A broken read can only ever give somebody the design that
          shipped.
        */}
        <Script id="theme-preload" strategy="beforeInteractive">
          {`try{var t=localStorage.getItem('costume-theme');`
          + `if(t&&t!=='paper'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}`}
        </Script>
        {children}
      </body>
    </html>
  );
}
