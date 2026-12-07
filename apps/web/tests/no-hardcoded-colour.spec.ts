/**
 * ══ A COLOUR IN A COMPONENT IS A SECOND COPY OF A TOKEN, UNTIL PROVEN OTHERWISE ══
 *
 * `globals.css` opens with the reason: the prototype put `style=""` on 1,557
 * elements, `font-size:12.5px` 595 times, and changing the accent meant 220
 * edits. Tokens are declared once so the design language is a thing you can
 * change rather than a thing you repeat.
 *
 * A hex typed into a `.tsx` is outside that. It is not merely untidy — it
 * DRIFTS, silently, and the drift is invisible in a diff of either file.
 *
 * ── WHAT THIS FOUND WHEN IT WAS WRITTEN ──
 *
 * Eight hex literals. Four were defects:
 *
 *   ActorBodySimulator  token('--accent',  '#b03a26')  real --accent  #b93c26
 *                       token('--ink',     '#241f1c')  real --ink     #1c1814
 *                       token('--surface', '#ffffff')  real --surface #faf7f0
 *
 * Three fallbacks that had drifted from the tokens they stood in for — and the
 * third is the one that matters, because white is exactly what this design
 * refuses: tokens.ts calls the ground "warm paper, not white". Nor was it a
 * dead path. `token()` returns its fallback whenever `window` is undefined, so
 * a server render drew with all three. The comment directly above `token()`
 * says using the token "rather than repeating a hex is what keeps this drawing
 * part of the same design system" — the intent was written down and the values
 * had drifted out from under it.
 *
 *   BudgetPanel         'var(--mood-melancholic, #2b5c86)'
 *
 * read a custom property that DOES NOT EXIST. There are no `--mood-*`
 * properties anywhere in globals.css; the mood colours live only in
 * lib/tokens.ts, which is why ScenePanel, ScriptBook and SceneQuickLook import
 * MOOD instead. So the var() always fell through, the hex was the real value,
 * and the mechanism looked token-driven while being a disconnected duplicate.
 *
 * Note that the token-mirror guard could not have found any of these: it
 * compares lib/tokens.ts against :root, and these were hexes inside TSX. Three
 * places, three guards.
 *
 * ── AND TWO ARE LEGITIMATE, WHICH IS WHY THIS IS A LIST AND NOT A BAN ──
 *
 * Both checked rather than assumed — neither appears in lib/tokens.ts or in
 * globals.css, so neither is a duplicate of anything.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Colours that are NOT design-system values, by file and hex.
 *
 * Enumerated, with the reason in the file beside each one. A new literal fails
 * until somebody either sources it from a token or writes down why it is not
 * one — which is the whole transaction this guard exists to force.
 */
const NOT_A_TOKEN: ReadonlyArray<readonly [string, string]> = [
  /* The woven ground the stitch preview is drawn ON — a material being
     simulated, not a surface of the interface. A token for it would put a
     value in the design system that no screen should reuse. */
  ['components/EmbroideryCanvas.tsx', '#e8e2d6'],
  /* An SVG drop shadow at 28% opacity: an optical effect, not a colour
     anything is painted in. The gradient stops beside it do use
     var(--surface), so the file is not reaching for a literal where a token
     exists. It moved with the silhouette out of BodySimulationPanel.tsx
     (Update 5, Prompt 14a); the value did not change. */
  ['components/body/Silhouette.tsx', '#20160c'],
  /* The night sky of the sign-in's canvas reel (Update 5, Prompt 18.3): three
     stops of one radial gradient, copied from the pack's own design
     (`mockups/reel.js`, the source of its placeholder video). A scene being
     painted on a canvas, as the embroidery ground above is a material — no
     surface of the interface is that colour, and a token for it would offer
     every screen a value only this backdrop should use. */
  ['components/HeroReel.tsx', '#24406a'],
  ['components/HeroReel.tsx', '#15294a'],
  ['components/HeroReel.tsx', '#0b1626'],
  /* The teacher's Community design (29 November 2026): his pastel card pairs and his verified badge's blue, copied as he drew them. His design's own colours, not the app's tokens: no other screen should reuse them. */
  ['components/CommunityStudio.tsx', '#2a5282'],
  ['components/CommunityStudio.tsx', '#b4e3cc'],
  ['components/CommunityStudio.tsx', '#b9d3f5'],
  ['components/CommunityStudio.tsx', '#cfe4a8'],
  ['components/CommunityStudio.tsx', '#d4c2f3'],
  ['components/CommunityStudio.tsx', '#d9f3e6'],
  ['components/CommunityStudio.tsx', '#dbe9fb'],
  ['components/CommunityStudio.tsx', '#e6cfa9'],
  ['components/CommunityStudio.tsx', '#e8f2d6'],
  ['components/CommunityStudio.tsx', '#ece3fb'],
  ['components/CommunityStudio.tsx', '#f5ead9'],
  ['components/CommunityStudio.tsx', '#f6bdd6'],
  ['components/CommunityStudio.tsx', '#fde0ec'],
  ['components/CommunityStudio.tsx', '#ffc9ad'],
  ['components/CommunityStudio.tsx', '#ffe19a'],
  ['components/CommunityStudio.tsx', '#ffe3d0'],
  ['components/CommunityStudio.tsx', '#fff4c2'],
  /* The teacher's Made to Measure board cards (Content Studio menu, 27 November 2026): the fallback of his card colour pairs, as drawn. */
  ['components/MadeToMeasureStudio.tsx', '#e9c93a'],
  ['components/MadeToMeasureStudio.tsx', '#ffec82'],
  /* The teacher's Measurement Library (29 November 2026): his folder-card palettes, the guide figure's ink, red and paper, India's flag (saffron, white, green, navy), WhatsApp's green and YouTube's red — brand and flag colours that must be exact, and his design's own. */
  ['components/MeasurementLibraryStudio.tsx', '#000080'],
  ['components/MeasurementLibraryStudio.tsx', '#138808'],
  ['components/MeasurementLibraryStudio.tsx', '#1d1b18'],
  ['components/MeasurementLibraryStudio.tsx', '#25d366'],
  ['components/MeasurementLibraryStudio.tsx', '#26231f'],
  ['components/MeasurementLibraryStudio.tsx', '#5a3d00'],
  ['components/MeasurementLibraryStudio.tsx', '#667489'],
  ['components/MeasurementLibraryStudio.tsx', '#6c665e'],
  ['components/MeasurementLibraryStudio.tsx', '#9c2a2a'],
  ['components/MeasurementLibraryStudio.tsx', '#f7c96b'],
  ['components/MeasurementLibraryStudio.tsx', '#fbf8f2'],
  ['components/MeasurementLibraryStudio.tsx', '#ff0000'],
  ['components/MeasurementLibraryStudio.tsx', '#ff9933'],
  ['components/MeasurementLibraryStudio.tsx', '#ffe9a8'],
  /* The teacher's Moodboards (27 November 2026): his card colour pairs' fallback, the All tab's greys and the empty-note grey, as drawn. */
  ['components/ReferenceBoards.tsx', '#8e9aae'],
  ['components/ReferenceBoards.tsx', '#dfe5ee'],
  ['components/ReferenceBoards.tsx', '#e9c93a'],
  ['components/ReferenceBoards.tsx', '#eef1f6'],
  ['components/ReferenceBoards.tsx', '#ffec82'],
  /* The teacher's 7 December commerce pages (0178): the marks his seller block prints — Google Maps' pin red,
     Instagram's gradient, Facebook's blue and YouTube's red — brand colours that must be exact, as he drew them. */
  ['components/commerce/glyphs.tsx', '#ea4335'],
  ['components/commerce/glyphs.tsx', '#feda75'],
  ['components/commerce/glyphs.tsx', '#fa7e1e'],
  ['components/commerce/glyphs.tsx', '#d62976'],
  ['components/commerce/glyphs.tsx', '#962fbf'],
  ['components/commerce/glyphs.tsx', '#4f5bd5'],
  ['components/commerce/glyphs.tsx', '#1877f2'],
  ['components/commerce/glyphs.tsx', '#ff0000'],
];

function tsxFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.next')) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) tsxFiles(full, found);
    else if (entry.endsWith('.tsx')) found.push(full);
  }
  return found;
}

/**
 * Hex literals in CODE, not in prose.
 *
 * Comments are excluded deliberately. `PalettePanel` carries the sentence
 * 'the writer wrote "black", not `#000000`' — a comment ARGUING AGAINST
 * inventing a hex. A scan that fired on it would be the claim-scan trap this
 * repo has already recorded twice: a guard matching the words of a thing while
 * the sentence makes the opposite point, pressuring the next person to delete
 * a true statement. It is also why the first count of this was eight and not
 * the eleven it was reported as.
 */
function literals(text: string): string[] {
  const withoutComments = text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  return [...withoutComments.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toLowerCase());
}

test.describe('no component carries a colour the design system owns', () => {
  test('every hex literal in a component is on the list, with its reason', () => {
    const allowed = new Set(NOT_A_TOKEN.map(([f, h]) => `${f} ${h.toLowerCase()}`));

    const found: string[] = [];
    for (const file of tsxFiles(path.join(WEB_DIR, 'app')).concat(
      tsxFiles(path.join(WEB_DIR, 'components')),
      tsxFiles(path.join(WEB_DIR, 'lib')),
    )) {
      const rel = path.relative(WEB_DIR, file);
      for (const hex of literals(readFileSync(file, 'utf8'))) {
        if (!allowed.has(`${rel} ${hex}`)) found.push(`${rel} ${hex}`);
      }
    }

    /*
     * NON-VACUITY. An extractor that matched nothing would make the assertion
     * below true of the empty set — and this one has a comment-stripper in it,
     * which is exactly the kind of thing that can silently eat everything.
     */
    const probe = literals("const a = '#abcdef'; /* #012345 */ // #543210");
    expect(probe, 'the literal extractor is not working').toEqual(['#abcdef']);

    expect(
      [...new Set(found)].sort(),
      'a component carries a colour as a literal. Source it from lib/tokens.ts '
      + '(COLOR, MOOD) or from var() in a class — or, if it genuinely is not a '
      + 'design-system colour, add it to NOT_A_TOKEN with the reason',
    ).toEqual([]);
  });

  test('the list names nothing that has gone', () => {
    const stale: string[] = [];
    for (const [rel, hex] of NOT_A_TOKEN) {
      const text = readFileSync(path.join(WEB_DIR, rel), 'utf8');
      if (!literals(text).includes(hex.toLowerCase())) stale.push(`${rel} ${hex}`);
    }
    expect(
      stale,
      'NOT_A_TOKEN exempts a literal that is no longer there — delete the entry '
      + 'rather than leaving an exemption nobody can justify',
    ).toEqual([]);
  });
});
