import type { Metadata } from 'next';
import { headers } from 'next/headers';

/* The design's faces, from this site rather than Google's (its header says why), before anything that names them. */
import './fonts.css';
import './globals.css';
/* The ease-of-use pass. Its own file, after globals.css — see its header. */
import './ux.css';
/* The prototype parity build's screens. Its own file — see its header. */
import './parity.css';
/* The new look (Update 5, Prompt 17): the shell and the shared components, restyled once. */
import './look.css';
/* preview36's five other themes: token blocks only, last so they win. */
import './themes.css';
/* The teacher's 30 November design (copied, scripts/studio-css.mts), then our glue for it. Last, so his rules win ties. */
import './studio.css';
import './studio-app.css';
import './studio-hb.css';
import './studio-hb-app.css';
import './studio-pc.css';
import './studio-pc-app.css';
import './studio-ss.css';
import './studio-ss-app.css';
// Sir's 7 December commerce pages (Marketplace, Shop, My Library, Plan a collection, Pinterest mood board): their glue.
import './studio-commerce.css';
/* Sir's 7 December CMS (copied, scripts/studio-css.mts, cms- prefix), then our glue for it. */
import './cms.css';
/* Sir's 14 December CMS additions (the same script, over the rules of his 14 December file that the pages here use). */
import './cms-14dec.css';
/* His 14 December tax invoice, copied by hand (the file says why). */
import './cms-14dec-app.css';
import './cms-app.css';
import './cms-site.css';
/* Sir's 7 December People pages (Discussion room, Tailor Requests, Freelance gigs): our glue for his frame. */
import './studio-people.css';
/* Sir's 7 December Design customizations and styling: our glue for his shop and design studio. */
import './studio-s7-customize.css';
/* Sir's 10 December Payments (0192): the wallet, add-ons, the plans' cycle switch and the admin console's Payments. */
import './payments.css';
/* His small grey labels, darkened in the same hue to pass 4.5:1 (the file says which). Last, so it wins. */
import './studio-contrast.css';

import { Suspense } from 'react';

import { PageViewBeacon } from '../components/PageViewBeacon';
import { SiteFonts } from '../components/SiteFonts';
import { THEME_BOOT } from '../lib/themes';
import { readSession } from '../lib/proxy';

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
 * THE DEFAULT LOOK, AND SIX OTHERS. The approved design's values live in
 * lib/tokens.ts and the :root block of globals.css (Update 2, Prompt 2b), and
 * they are the default. Update 3 took the theme switch out ("one look"); the
 * teacher's preview36 puts six themes back, picked from swatches in the
 * sidebar, so the other five are token blocks in app/themes.css, with
 * Marigold, Update 4's new look, beside them (a theme until D20 approves it).
 *
 * THEME_BOOT runs before the first paint: it sets `data-theme` (and the
 * folded rail and groups) from this browser's storage, so no page flashes in
 * the default colours first. The attributes are set on the client only, hence
 * `suppressHydrationWarning` on <html>, which covers that element's own
 * attributes and nothing below it.
 *
 * The fonts are the design's: Fraunces (with a true italic, for the emphasised
 * half of a page title), Inter, and JetBrains Mono for values. preview36's
 * chrome adds two (the look as preview36 draws it, 23–24 November 2026):
 * Fraunces at 800 (+ New Project, the helper's label) and Manrope at 700 (the
 * Menu bar's two dropdowns and Back). A theme's own faces load only when that
 * theme is chosen. They are served from this site (app/fonts.css), so nothing
 * from another origin stands between a phone and the first paint. None is
 * preloaded: each loads when a page draws it, and text shows in the fallback
 * face until then (font-display: swap). Preloading three of them was tried and
 * measured: on a throttled phone their bytes queued ahead of the stylesheets
 * and the sign-in painted later (perf:budget's sign-in LCP, 3,080 ms to
 * 3,372 ms), while /about's paint did not move.
 *
 * THE NONCE (Update 5, Prompt 19.2). Every page's Content-Security-Policy
 * (lib/csp.ts, set by middleware.ts) refuses inline scripts that do not carry
 * this request's nonce, so THEME_BOOT carries it. Reading the request's headers
 * also makes every page render per request, which a nonce needs: a page built
 * ahead of time has no request to take a nonce from. The browser hides a
 * nonce from the DOM once parsed, so the client never sees the value the
 * server rendered; the script's hydration warning is suppressed for that alone.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  // Sir's Usage analytics counts the pages signed-in people open (0165); a visitor is not counted.
  const signedIn = (await readSession()) !== null;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* A fixed string from lib/themes.ts; nothing in it comes from a user. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}<SiteFonts />{signedIn ? <Suspense fallback={null}><PageViewBeacon /></Suspense> : null}</body>
    </html>
  );
}
