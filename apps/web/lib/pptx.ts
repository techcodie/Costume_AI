/**
 * POWERPOINT EXPORT (D40; Update 5, Prompt 13d) — a deck described as data,
 * written by `pptxgenjs`.
 *
 * ── BUNDLED, NEVER FROM A CDN ──
 *
 * preview36 loaded `pptxgen.bundle.js` from cdnjs when PPT was first pressed.
 * D40 bundles it (`pptxgenjs` in apps/web's dependencies), and it is imported
 * only when somebody asks for a deck, so no page carries its weight until then.
 * `writeFile({ fileName })` downloads the file in the browser with the
 * PowerPoint type (pptxgenjs 4.0.1's documentation, read 22 November 2026).
 *
 * ── THE SAME WORDS AS THE PAGE ──
 *
 * A deck says what its page says: who wrote what ("Written by Claude Sonnet
 * 5.5 from 4 of your sources", "found in your library … no AI wrote this"),
 * and which numbers are our count ("#3 (our count)"). The builders
 * (`researchDeck` in lib/research.ts, `proposalDeck` in lib/proposal-deck.ts)
 * produce the words; this file only lays them out.
 *
 * ── NOTHING IS CUT ──
 *
 * A slide holds a bounded number of lines; the rest continue on the next
 * slide under the same title, "(continued)". A deck that dropped the
 * fifteenth source to fit would be a shorter list presented as the list.
 */
import type PptxGenJS from 'pptxgenjs';

import { COLOR } from './tokens';

export interface DeckLine {
  text: string;
  /** A bulleted point, as the page lists it. */
  bullet?: boolean;
  /** Smaller, quieter type: a label saying who wrote what, a provenance note. */
  note?: boolean;
}

export interface DeckSlide { title: string; lines: DeckLine[] }

export interface Deck {
  fileName: string;
  /** The title slide. */
  title: string;
  subtitle: string;
  /** The title slide's foot: when it was prepared, and any provenance the whole deck needs. */
  foot: string[];
  slides: DeckSlide[];
}

/** Lines a 16:9 slide holds at the body size before the next slide continues it. */
export const LINES_PER_SLIDE = 12;

/** pptxgenjs colours are hex without the hash. */
const hex = (c: string): string => c.replace('#', '').toUpperCase();

/** Split each slide's lines into slides of at most LINES_PER_SLIDE, continuing under the same title. */
export function paginateSlides(slides: readonly DeckSlide[]): DeckSlide[] {
  const out: DeckSlide[] = [];
  for (const s of slides) {
    if (s.lines.length <= LINES_PER_SLIDE) { out.push(s); continue; }
    for (let i = 0; i < s.lines.length; i += LINES_PER_SLIDE) {
      out.push({ title: i === 0 ? s.title : `${s.title} (continued)`, lines: s.lines.slice(i, i + LINES_PER_SLIDE) });
    }
  }
  return out;
}

function fill(pptx: PptxGenJS, deck: Deck): void {
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = deck.title;
  pptx.subject = deck.subtitle;
  pptx.company = 'CostumeAI Studio';

  const cover = pptx.addSlide();
  cover.addText(deck.title, { x: 0.6, y: 1.2, w: 8.8, h: 1, fontSize: 32, bold: true, color: hex(COLOR.accent) });
  cover.addText(deck.subtitle, { x: 0.6, y: 2.3, w: 8.8, h: 1.2, fontSize: 18, color: hex(COLOR.inkBody), valign: 'top' });
  if (deck.foot.length > 0) {
    cover.addText(deck.foot.map((t) => ({ text: t, options: { breakLine: true } })), { x: 0.6, y: 4.1, w: 8.8, h: 1.1, fontSize: 11, color: hex(COLOR.inkMuted), valign: 'top' });
  }

  for (const s of paginateSlides(deck.slides)) {
    const slide = pptx.addSlide();
    slide.addText(s.title, { x: 0.5, y: 0.3, w: 9, h: 0.7, fontSize: 24, bold: true, color: hex(COLOR.accent) });
    slide.addText(
      s.lines.map((l) => ({
        text: l.text,
        options: { bullet: l.bullet === true, breakLine: true, fontSize: l.note === true ? 11 : 14, color: hex(l.note === true ? COLOR.inkMuted : COLOR.ink) },
      })),
      { x: 0.5, y: 1.1, w: 9, h: 4.2, valign: 'top' },
    );
  }
}

/** Build the deck and download it. Loads pptxgenjs from the app's own bundle on first use. */
export async function downloadDeck(deck: Deck): Promise<void> {
  const { default: Pptx } = await import('pptxgenjs');
  const pptx = new Pptx();
  fill(pptx, deck);
  await pptx.writeFile({ fileName: deck.fileName });
}
