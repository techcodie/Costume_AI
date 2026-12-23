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

import { describe, expect, test } from 'vitest';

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
  /* Sir's 7 December CMS (his admin panel, a design of its own with --cms-* tokens): the accent he gives each KPI tile,
     chart series, chip and avatar, copied from his file with his look. They are his CMS palette, not the app's design system. */
  ['components/cms/CardsView.tsx', '#e6e0d0'],
  ['components/cms/bits.tsx', '#6a4fd0'],
  ['components/cms/bits.tsx', '#e8e0ff'],
  ['components/cms/cards.tsx', '#6a4fd0'],
  ['components/cms/cards.tsx', '#ffffff'],
  ['components/cms/charts.tsx', '#1d1b16'],
  ['components/cms/charts.tsx', '#eee9da'],
  ['components/cms/pages/Analytics.tsx', '#1f9a7b'],
  ['components/cms/pages/Analytics.tsx', '#4a463b'],
  ['components/cms/pages/Analytics.tsx', '#8b6cf0'],
  ['components/cms/pages/Analytics.tsx', '#d98a1d'],
  ['components/cms/pages/Analytics.tsx', '#e0527a'],
  ['components/cms/pages/Analytics.tsx', '#f1eee4'],
  ['components/cms/pages/Approvals.tsx', '#3b7bdc'],
  ['components/cms/pages/Approvals.tsx', '#9a95a8'],
  ['components/cms/pages/Approvals.tsx', '#e8e0ff'],
  ['components/cms/pages/Consult.tsx', '#1f9a7b'],
  ['components/cms/pages/Dashboard.tsx', '#1f9a7b'],
  ['components/cms/pages/Dashboard.tsx', '#2c9bb5'],
  ['components/cms/pages/Dashboard.tsx', '#3b7bdc'],
  ['components/cms/pages/Dashboard.tsx', '#8b6cf0'],
  ['components/cms/pages/Dashboard.tsx', '#b24fc4'],
  ['components/cms/pages/Dashboard.tsx', '#d2603a'],
  ['components/cms/pages/Dashboard.tsx', '#d98a1d'],
  ['components/cms/pages/Dashboard.tsx', '#e0527a'],
  ['components/cms/pages/DesignStudio.tsx', '#1f9a7b'],
  ['components/cms/pages/DesignStudio.tsx', '#8b6cf0'],
  ['components/cms/pages/DesignStudio.tsx', '#d98a1d'],
  ['components/cms/pages/DesignStudio.tsx', '#e0527a'],
  ['components/cms/pages/Houses.tsx', '#1f9a7b'],
  ['components/cms/pages/Houses.tsx', '#8b6cf0'],
  ['components/cms/pages/Houses.tsx', '#d98a1d'],
  ['components/cms/pages/Houses.tsx', '#e0527a'],
  ['components/cms/pages/Leads.tsx', '#1f9a7b'],
  ['components/cms/pages/Leads.tsx', '#8b6cf0'],
  ['components/cms/pages/Leads.tsx', '#d2603a'],
  ['components/cms/pages/Market.tsx', '#1f9a7b'],
  ['components/cms/pages/Market.tsx', '#3b7bdc'],
  ['components/cms/pages/Market.tsx', '#8b6cf0'],
  ['components/cms/pages/Measure.tsx', '#1f9a7b'],
  ['components/cms/pages/Measure.tsx', '#8b6cf0'],
  ['components/cms/pages/Measure.tsx', '#d98a1d'],
  ['components/cms/pages/Measure.tsx', '#e0527a'],
  ['components/cms/pages/Merch.tsx', '#1f9a7b'],
  ['components/cms/pages/Merch.tsx', '#3b7bdc'],
  ['components/cms/pages/Merch.tsx', '#d98a1d'],
  ['components/cms/pages/Merch.tsx', '#e0527a'],
  ['components/cms/pages/Orders.tsx', '#1f9a7b'],
  ['components/cms/pages/Orders.tsx', '#8b6cf0'],
  ['components/cms/pages/Orders.tsx', '#d98a1d'],
  ['components/cms/pages/ProjectsNotepad.tsx', '#1f9a7b'],
  ['components/cms/pages/ProjectsNotepad.tsx', '#8b6cf0'],
  ['components/cms/pages/ProjectsNotepad.tsx', '#d98a1d'],
  ['components/cms/pages/ProjectsNotepad.tsx', '#e0527a'],
  ['components/cms/pages/Proposals.tsx', '#1f9a7b'],
  ['components/cms/pages/Proposals.tsx', '#8b6cf0'],
  ['components/cms/pages/Proposals.tsx', '#d98a1d'],
  ['components/cms/pages/Shop.tsx', '#1f9a7b'],
  ['components/cms/pages/Shop.tsx', '#8b6cf0'],
  ['components/cms/pages/Shop.tsx', '#b24fc4'],
  ['components/cms/pages/Shop.tsx', '#d2603a'],
  ['components/cms/pages/SystemPages.tsx', '#1f9a7b'],
  ['components/cms/pages/SystemPages.tsx', '#2c9bb5'],
  ['components/cms/pages/SystemPages.tsx', '#8b6cf0'],
  ['components/cms/pages/SystemPages.tsx', '#d98a1d'],
  ['components/cms/pages/SystemPages.tsx', '#e0527a'],
  ['components/cms/pages/Tailors.tsx', '#1f9a7b'],
  ['components/cms/pages/Tailors.tsx', '#8b6cf0'],
  ['components/cms/pages/Tailors.tsx', '#d2603a'],
  ['components/cms/pages/Tailors.tsx', '#d98a1d'],
  /* The Global forum's country flags (sir's 7 December Community): national flag colours, which must be exact. */
  ['components/people/Flag.tsx', '#000a8c'],
  ['components/people/Flag.tsx', '#0047a0'],
  ['components/people/Flag.tsx', '#0055a4'],
  ['components/people/Flag.tsx', '#00732f'],
  ['components/people/Flag.tsx', '#008751'],
  ['components/people/Flag.tsx', '#009246'],
  ['components/people/Flag.tsx', '#012169'],
  ['components/people/Flag.tsx', '#138808'],
  ['components/people/Flag.tsx', '#3c3b6e'],
  ['components/people/Flag.tsx', '#aa151b'],
  ['components/people/Flag.tsx', '#b22234'],
  ['components/people/Flag.tsx', '#bc002d'],
  ['components/people/Flag.tsx', '#c8102e'],
  ['components/people/Flag.tsx', '#cd2e3a'],
  ['components/people/Flag.tsx', '#ce2b37'],
  ['components/people/Flag.tsx', '#dd0000'],
  ['components/people/Flag.tsx', '#ef4135'],
  ['components/people/Flag.tsx', '#f1bf00'],
  ['components/people/Flag.tsx', '#ff0000'],
  ['components/people/Flag.tsx', '#ff9933'],
  ['components/people/Flag.tsx', '#ffce00'],
  /* Sir's 7 December Freelance gigs: his colour for each crew role and his avatar palette, as his file maps them. */
  ['components/people/GigsStudio.tsx', '#0e7490'],
  ['components/people/GigsStudio.tsx', '#0f7a5a'],
  ['components/people/GigsStudio.tsx', '#0f8f57'],
  ['components/people/GigsStudio.tsx', '#1b3a5c'],
  ['components/people/GigsStudio.tsx', '#2563eb'],
  ['components/people/GigsStudio.tsx', '#475569'],
  ['components/people/GigsStudio.tsx', '#5b3fd0'],
  ['components/people/GigsStudio.tsx', '#5d3f8f'],
  ['components/people/GigsStudio.tsx', '#7a1530'],
  ['components/people/GigsStudio.tsx', '#7a3cff'],
  ['components/people/GigsStudio.tsx', '#8a5a14'],
  ['components/people/GigsStudio.tsx', '#9b5fc0'],
  ['components/people/GigsStudio.tsx', '#b3123f'],
  ['components/people/GigsStudio.tsx', '#b45309'],
  ['components/people/GigsStudio.tsx', '#c0152f'],
  ['components/people/GigsStudio.tsx', '#c2410c'],
  /* Sir's 7 December Billing: the miniature drawings of his three invoice designs in the design picker, in their printed colours. */
  ['components/ops/billing/Editor.tsx', '#1d1512'],
  ['components/ops/billing/Editor.tsx', '#4d6bd6'],
  ['components/ops/billing/Editor.tsx', '#b3231a'],
  ['components/ops/billing/Editor.tsx', '#e6e9f2'],
  ['components/ops/billing/Editor.tsx', '#e9eefc'],
  ['components/ops/billing/Editor.tsx', '#fcf3e6'],
  /* Sir's 7 December Billing Reports: his chart's Sales and Purchases series, its axis grey and the GST summary's rule, as he drew them. */
  ['components/ops/billing/Views.tsx', '#14285f'],
  ['components/ops/billing/Views.tsx', '#6b6f7a'],
  ['components/ops/billing/Views.tsx', '#b3123f'],
  ['components/ops/billing/Views.tsx', '#dfe2ec'],
  /* Sir's 7 December Demo Studio (components/about/demo/): the colours of his animated demo screens, copied from his demo
     module as he drew them — each demo's accent, tags, bars and drawn tiles. A demo's palette, not the app's design system. */
  ['components/about/demo/DemoStudio.tsx', '#0f8f57'],
  ['components/about/demo/DemoStudio.tsx', '#1c2b4a'],
  ['components/about/demo/DemoStudio.tsx', '#b45309'],
  ['components/about/demo/DemoStudio.tsx', '#c2410c'],
  ['components/about/demo/DemoStudio.tsx', '#e8a33a'],
  ['components/about/demo/stage.tsx', '#2a2d33'],
  ['components/about/demo/stage.tsx', '#7a3cff'],
  ['components/about/demo/stage.tsx', '#9fb4c8'],
  ['components/about/demo/stage.tsx', '#c2410c'],
  ['components/about/demo/stage.tsx', '#c9a97a'],
  ['components/about/demo/stages-ai.tsx', '#0b7285'],
  ['components/about/demo/stages-ai.tsx', '#0f8f57'],
  ['components/about/demo/stages-ai.tsx', '#1c2b4a'],
  ['components/about/demo/stages-ai.tsx', '#1f1b2e'],
  ['components/about/demo/stages-ai.tsx', '#2a2d33'],
  ['components/about/demo/stages-ai.tsx', '#6b7a5e'],
  ['components/about/demo/stages-ai.tsx', '#7a3cff'],
  ['components/about/demo/stages-ai.tsx', '#8a5a1a'],
  ['components/about/demo/stages-ai.tsx', '#8a8576'],
  ['components/about/demo/stages-ai.tsx', '#b3123f'],
  ['components/about/demo/stages-ai.tsx', '#b45309'],
  ['components/about/demo/stages-ai.tsx', '#c2410c'],
  ['components/about/demo/stages-ai.tsx', '#e8b84a'],
  ['components/about/demo/stages-co.tsx', '#0b7285'],
  ['components/about/demo/stages-co.tsx', '#0f8f57'],
  ['components/about/demo/stages-co.tsx', '#1f1b2e'],
  ['components/about/demo/stages-co.tsx', '#2563eb'],
  ['components/about/demo/stages-co.tsx', '#7a3cff'],
  ['components/about/demo/stages-co.tsx', '#8a8576'],
  ['components/about/demo/stages-co.tsx', '#b3123f'],
  ['components/about/demo/stages-co.tsx', '#b45309'],
  ['components/about/demo/stages-co.tsx', '#c2410c'],
  ['components/about/demo/stages-co.tsx', '#f4efff'],
  ['components/about/demo/stages-co.tsx', '#faf8f3'],
  ['components/about/demo/stages-cp.tsx', '#0b7285'],
  ['components/about/demo/stages-cp.tsx', '#0f8f57'],
  ['components/about/demo/stages-cp.tsx', '#1c2b4a'],
  ['components/about/demo/stages-cp.tsx', '#1f4274'],
  ['components/about/demo/stages-cp.tsx', '#2a2d33'],
  ['components/about/demo/stages-cp.tsx', '#3a2d1e'],
  ['components/about/demo/stages-cp.tsx', '#7a1d2e'],
  ['components/about/demo/stages-cp.tsx', '#7a3cff'],
  ['components/about/demo/stages-cp.tsx', '#8a1c2b'],
  ['components/about/demo/stages-cp.tsx', '#b3123f'],
  ['components/about/demo/stages-cp.tsx', '#b45309'],
  ['components/about/demo/stages-cp.tsx', '#bfe6d8'],
  ['components/about/demo/stages-cp.tsx', '#c2255c'],
  ['components/about/demo/stages-cp.tsx', '#c2410c'],
  ['components/about/demo/stages-cp.tsx', '#c9a97a'],
  ['components/about/demo/stages-cp.tsx', '#d8c4a4'],
  ['components/about/demo/stages-cp.tsx', '#d9d3c0'],
  ['components/about/demo/stages-cp.tsx', '#e8b84a'],
  ['components/about/demo/stages-cp.tsx', '#f4f0e6'],
  ['components/about/demo/stages-cp.tsx', '#fbd0ad'],
  ['components/about/demo/stages-cs.tsx', '#0b7285'],
  ['components/about/demo/stages-cs.tsx', '#0f8f57'],
  ['components/about/demo/stages-cs.tsx', '#1f1b2e'],
  ['components/about/demo/stages-cs.tsx', '#2a2d33'],
  ['components/about/demo/stages-cs.tsx', '#3b4a3a'],
  ['components/about/demo/stages-cs.tsx', '#7a3cff'],
  ['components/about/demo/stages-cs.tsx', '#8a1c2b'],
  ['components/about/demo/stages-cs.tsx', '#8a8576'],
  ['components/about/demo/stages-cs.tsx', '#b3123f'],
  ['components/about/demo/stages-cs.tsx', '#b45309'],
  ['components/about/demo/stages-cs.tsx', '#c2410c'],
  ['components/about/demo/stages-cs.tsx', '#c9a97a'],
  ['components/about/demo/stages-cs.tsx', '#e0364f'],
  ['components/about/demo/stages-cs.tsx', '#e4e1d6'],
  ['components/about/demo/stages-ds.tsx', '#0b7285'],
  ['components/about/demo/stages-ds.tsx', '#0f8f57'],
  ['components/about/demo/stages-ds.tsx', '#1c2b4a'],
  ['components/about/demo/stages-ds.tsx', '#1f3fae'],
  ['components/about/demo/stages-ds.tsx', '#1f4274'],
  ['components/about/demo/stages-ds.tsx', '#6b7a5e'],
  ['components/about/demo/stages-ds.tsx', '#7a3cff'],
  ['components/about/demo/stages-ds.tsx', '#8a1c2b'],
  ['components/about/demo/stages-ds.tsx', '#8a5a1a'],
  ['components/about/demo/stages-ds.tsx', '#8a8576'],
  ['components/about/demo/stages-ds.tsx', '#9d96ad'],
  ['components/about/demo/stages-ds.tsx', '#b3123f'],
  ['components/about/demo/stages-ds.tsx', '#b45309'],
  ['components/about/demo/stages-ds.tsx', '#c2410c'],
  ['components/about/demo/stages-ds.tsx', '#cfc6f2'],
  ['components/about/demo/stages-ds.tsx', '#d8c4a4'],
  ['components/about/demo/stages-ds.tsx', '#e8b84a'],
  ['components/about/demo/stages-ds.tsx', '#f6f0ff'],
  ['components/about/demo/stages-ds.tsx', '#fffdf8'],
  ['components/about/demo/stages-ds.tsx', '#ffffff'],
  ['components/about/demo/stages-gg.tsx', '#0f8f57'],
  ['components/about/demo/stages-gg.tsx', '#1c2b4a'],
  ['components/about/demo/stages-gg.tsx', '#6b7a5e'],
  ['components/about/demo/stages-gg.tsx', '#7a3cff'],
  ['components/about/demo/stages-gg.tsx', '#7fcba1'],
  ['components/about/demo/stages-gg.tsx', '#8a5a1a'],
  ['components/about/demo/stages-gg.tsx', '#a21caf'],
  ['components/about/demo/stages-gg.tsx', '#c2410c'],
  ['components/about/demo/stages-gg.tsx', '#e8f7ee'],
  ['components/about/demo/stages-my.tsx', '#0b7285'],
  ['components/about/demo/stages-my.tsx', '#0f8f57'],
  ['components/about/demo/stages-my.tsx', '#1c2b4a'],
  ['components/about/demo/stages-my.tsx', '#7a3cff'],
  ['components/about/demo/stages-my.tsx', '#8a1c2b'],
  ['components/about/demo/stages-my.tsx', '#8a8576'],
  ['components/about/demo/stages-my.tsx', '#b3123f'],
  ['components/about/demo/stages-my.tsx', '#b45309'],
  ['components/about/demo/stages-my.tsx', '#c2410c'],
  ['components/about/demo/stages-my.tsx', '#e0364f'],
  ['components/about/demo/stages-my.tsx', '#e8e1f5'],
  ['components/about/demo/stages-my.tsx', '#f1c36b'],
  ['components/about/demo/stages-my.tsx', '#fff6e5'],
  ['components/about/demo/stages-op.tsx', '#0b7285'],
  ['components/about/demo/stages-op.tsx', '#0f8f57'],
  ['components/about/demo/stages-op.tsx', '#7a3cff'],
  ['components/about/demo/stages-op.tsx', '#b3123f'],
  ['components/about/demo/stages-op.tsx', '#b45309'],
  ['components/about/demo/stages-op.tsx', '#c2410c'],
  ['components/about/demo/stages-pp.tsx', '#0e7490'],
  ['components/about/demo/stages-pp.tsx', '#0f8f57'],
  ['components/about/demo/stages-pp.tsx', '#1f1b2e'],
  ['components/about/demo/stages-pp.tsx', '#7a3cff'],
  ['components/about/demo/stages-pp.tsx', '#8a8576'],
  ['components/about/demo/stages-pp.tsx', '#c2410c'],
  /* The proposal demo's compliance ring: the editor panel's amber and red levels (components/proposal/ProposalSide.tsx). */
  ['components/about/demo/stages-pp.tsx', '#d6336c'],
  ['components/about/demo/stages-pp.tsx', '#d98a00'],
  ['components/about/demo/stages-pp.tsx', '#eef2f5'],
  ['components/about/demo/stages-sh.tsx', '#0b7285'],
  ['components/about/demo/stages-sh.tsx', '#0f8f57'],
  ['components/about/demo/stages-sh.tsx', '#1c2b4a'],
  ['components/about/demo/stages-sh.tsx', '#1f1b2e'],
  ['components/about/demo/stages-sh.tsx', '#1f4274'],
  ['components/about/demo/stages-sh.tsx', '#2a2d33'],
  ['components/about/demo/stages-sh.tsx', '#7a3cff'],
  ['components/about/demo/stages-sh.tsx', '#8a5a1a'],
  ['components/about/demo/stages-sh.tsx', '#8a8576'],
  ['components/about/demo/stages-sh.tsx', '#a21caf'],
  ['components/about/demo/stages-sh.tsx', '#b3123f'],
  ['components/about/demo/stages-sh.tsx', '#b3a9a0'],
  ['components/about/demo/stages-sh.tsx', '#b45309'],
  ['components/about/demo/stages-sh.tsx', '#c2410c'],
  ['components/about/demo/stages-ss.tsx', '#0b7285'],
  ['components/about/demo/stages-ss.tsx', '#0f8f57'],
  ['components/about/demo/stages-ss.tsx', '#2a2d33'],
  ['components/about/demo/stages-ss.tsx', '#3b4a3a'],
  ['components/about/demo/stages-ss.tsx', '#6b6659'],
  ['components/about/demo/stages-ss.tsx', '#7a3cff'],
  ['components/about/demo/stages-ss.tsx', '#8a1c2b'],
  ['components/about/demo/stages-ss.tsx', '#8a8576'],
  ['components/about/demo/stages-ss.tsx', '#9fb4c8'],
  ['components/about/demo/stages-ss.tsx', '#b3123f'],
  ['components/about/demo/stages-ss.tsx', '#b45309'],
  ['components/about/demo/stages-ss.tsx', '#c2410c'],
  ['components/about/demo/stages-ss.tsx', '#c9a97a'],
  ['components/about/demo/stages-ss.tsx', '#cfc9ff'],
  ['components/about/demo/stages-ss.tsx', '#f7f5ff'],
  ['components/about/demo/stages-ss.tsx', '#fff5f6'],
  /* Sir's 7 December Send proposal: his score ring (`ring()`), its three level colours, its track and its figure, as he drew them. */
  ['components/proposal/ProposalSide.tsx', '#0f8f57'],
  ['components/proposal/ProposalSide.tsx', '#1a1a1a'],
  ['components/proposal/ProposalSide.tsx', '#d6336c'],
  ['components/proposal/ProposalSide.tsx', '#d98a00'],
  ['components/proposal/ProposalSide.tsx', '#eee9dc'],
  /* Sir's 7 December Design customizations and styling: his sixteen garment colours, his print artworks and the studio's
     drawing colours, copied from his customisation studio as he drew them. A product's colour choices, not the app's design system. */
  ['components/customize/CustomizeStudio.tsx', '#111111'],
  ['components/customize/CustomizeStudio.tsx', '#1b3a5c'],
  ['components/customize/CustomizeStudio.tsx', '#9a9a9a'],
  ['components/customize/CustomizeStudio.tsx', '#d9dee6'],
  ['components/customize/CustomizeStudio.tsx', '#e0b45a'],
  ['components/customize/CustomizeStudio.tsx', '#e2703a'],
  ['components/customize/CustomizeStudio.tsx', '#eef0f3'],
  ['components/customize/CustomizeStudio.tsx', '#f3ead6'],
  ['components/customize/CustomizeStudio.tsx', '#ffffff'],
  ['components/customize/garment.tsx', '#111111'],
  ['components/customize/garment.tsx', '#8a8a8a'],
  ['components/customize/garment.tsx', '#ec7aa0'],
  /* Sir's 7 December Settings: his usage meters' colours (one per meter, red when high) and his plan cards' gradients
     (Plus, Gold, Platinum), as he drew them. */
  ['components/settings/Billing.tsx', '#0e6a68'],
  ['components/settings/Billing.tsx', '#14506a'],
  ['components/settings/Billing.tsx', '#1b3a5c'],
  ['components/settings/Billing.tsx', '#3a2a12'],
  ['components/settings/Billing.tsx', '#3b4a5e'],
  ['components/settings/Billing.tsx', '#5d7088'],
  ['components/settings/Billing.tsx', '#8a5a14'],
  ['components/settings/Billing.tsx', '#c48a2c'],
  ['components/settings/Usage.tsx', '#0b7285'],
  ['components/settings/Usage.tsx', '#0f8f57'],
  ['components/settings/Usage.tsx', '#1b3a5c'],
  /* The fifth meter (payments, 0192): Team seats took his Scripts red, so Scripts, shown only when a plan
     limits scripts, is a dark ochre beside his four. */
  ['components/settings/Usage.tsx', '#7a5c00'],
  ['components/settings/Usage.tsx', '#9b5fc0'],
  ['components/settings/Usage.tsx', '#b3123f'],
  ['components/settings/Usage.tsx', '#c0152f'],
  /* Sir's 14 December CMS pages (0205-0219), the same CMS design as his 7 December pages above: the accent each tile,
     chip, chart series, status and avatar carries in his file, copied with his look. His CMS palette, not the app's
     design system. */
  ['components/cms/marketing/Audience.tsx', '#c0392b'],
  ['components/cms/pages/CardPartTools.tsx', '#111111'],
  ['components/cms/pages/CardPartTools.tsx', '#8a5a00'],
  ['components/cms/pages/CardPartTools.tsx', '#ffffff'],
  ['components/cms/pages/CardSectionTools.tsx', '#111111'],
  ['components/cms/pages/CardSectionTools.tsx', '#666666'],
  ['components/cms/pages/CardSectionTools.tsx', '#ffffff'],
  ['components/cms/pages/ContentPages.tsx', '#1f9a7b'],
  ['components/cms/pages/ContentPages.tsx', '#8b6cf0'],
  ['components/cms/pages/ContentPages.tsx', '#d2603a'],
  ['components/cms/pages/ContentPages.tsx', '#d98a1b'],
  ['components/cms/pages/EmailDesigner.tsx', '#1c1a24'],
  ['components/cms/pages/EmailDesigner.tsx', '#6a4fd0'],
  ['components/cms/pages/EmailDesigner.tsx', '#d9d4f0'],
  ['components/cms/pages/EmailDesigner.tsx', '#f3f1ec'],
  ['components/cms/pages/EmailDesigner.tsx', '#ffffff'],
  ['components/cms/pages/Influencers.tsx', '#1f9a52'],
  ['components/cms/pages/Influencers.tsx', '#222222'],
  ['components/cms/pages/Influencers.tsx', '#2f6fdc'],
  ['components/cms/pages/Influencers.tsx', '#2f7de1'],
  ['components/cms/pages/Influencers.tsx', '#6a4fd0'],
  ['components/cms/pages/Influencers.tsx', '#c0392b'],
  ['components/cms/pages/Influencers.tsx', '#c8232c'],
  ['components/cms/pages/Influencers.tsx', '#c98a1d'],
  ['components/cms/pages/Influencers.tsx', '#d0457a'],
  ['components/cms/pages/Influencers.tsx', '#d6322b'],
  ['components/cms/pages/Influencers.tsx', '#e8e4da'],
  ['components/cms/pages/Influencers.tsx', '#f3f1ec'],
  ['components/cms/pages/Influencers.tsx', '#faf8ff'],
  ['components/cms/pages/MarketingEmail.tsx', '#111111'],
  ['components/cms/pages/MarketingEmail.tsx', '#333333'],
  ['components/cms/pages/MarketingEmail.tsx', '#6a4fd0'],
  ['components/cms/pages/MarketingEmail.tsx', '#eeeeee'],
  ['components/cms/pages/MarketingEmail.tsx', '#ffffff'],
  ['components/cms/pages/OrderView.tsx', '#1d1b16'],
  ['components/cms/pages/OrderView.tsx', '#2fae6b'],
  ['components/cms/pages/PageDesigner.tsx', '#6a4fd0'],
  ['components/cms/pages/PageDesigner.tsx', '#ffffff'],
  ['components/cms/pages/Registrations.tsx', '#1f9a7b'],
  ['components/cms/pages/Registrations.tsx', '#3b7bdc'],
  ['components/cms/pages/Registrations.tsx', '#8b6cf0'],
  ['components/cms/pages/Registrations.tsx', '#b24fc4'],
  ['components/cms/pages/Registrations.tsx', '#d2a03a'],
  ['components/cms/pages/Registrations.tsx', '#e0783a'],
  ['components/cms/pages/Scripts.tsx', '#1f9a7b'],
  ['components/cms/pages/Scripts.tsx', '#8b6cf0'],
  ['components/cms/pages/Scripts.tsx', '#d98a1b'],
  ['components/cms/pages/Subscriptions.tsx', '#6a4fd0'],
  ['components/cms/pages/Subscriptions.tsx', '#c9c4d8'],
  ['components/cms/pages/Subscriptions.tsx', '#e8e4da'],
  ['components/cms/pages/Team.tsx', '#1f9a7b'],
  ['components/cms/pages/Team.tsx', '#8b6cf0'],
  ['components/cms/pages/Team.tsx', '#d2603a'],
  ['components/cms/pages/Team.tsx', '#d98a1d'],
  ['components/site/CardSections.tsx', '#666666'],
  /* The page editor's text colour picker opens on his CMS accent: a starting value for a colour the admin chooses,
     not a colour the interface is painted in. */
  ['components/cms/RichField.tsx', '#6a4fd0'],
  /* Live editing's own marks over sir's designed pages (15 December 2026): the focused text's outline and tint, and
     the notice that the editor could not open. They are drawn on top of a page in sir's palette and must stand
     apart from any of its colours, so they are the editor's, not the design system's. */
  ['components/site/Words.tsx', '#7a4100'],
  ['components/site/Words.tsx', '#7c3aed'],
  ['components/site/Words.tsx', '#fff4e5'],
  /* A STARTING VALUE for an <input type="color">, which takes nothing but a
     #rrggbb string: what the picker shows when an admin turns "Set the colour"
     on for the chat on another website. It is the chat's own accent, --sv-ac in
     studio.css, which embed.js falls back to as well. Nothing in this file is
     painted with it; the preview reads var(--pv-ac) from cms-assistant.css. */
  ['components/cms/assistant/ChatPrefsCards.tsx', '#9a2a12'],
  /* The admin's own letterhead colour, which prints on THEIR company's PDFs,
     not on any screen of ours. #1b3a5c is placeholder text showing the shape
     to type; #333333 is the colour picker's value while the typed text is not
     yet a valid #rrggbb, since the picker accepts nothing else. */
  ['components/cms/assistant/LetterheadTab.tsx', '#1b3a5c'],
  ['components/cms/assistant/LetterheadTab.tsx', '#333333'],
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

describe('no component carries a colour the design system owns', () => {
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
