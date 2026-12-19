/**
 * A PART OF ONE PAGE'S WORDS, DRAWN ON ANOTHER PAGE (0228; lib/site-words.ts).
 *
 * The Movie Merchandise tabs are typed over on /merchandise and drawn on its
 * three other tabs too; the Community heading on /graphic-designers and on the
 * Discussion room; the Research panel on /research and on Designer House's AI
 * Research; the Onboard dialog on the Tailor Network and on Designer House's
 * Vendors. Each other page reads the words its part was published with, the way
 * the part's own page does on the server, so a published word reads the same
 * everywhere the text is drawn. Never typed over here: only the part's own page
 * opens in Live editing.
 */
import { readPublishedWords } from '../../lib/site-words-server';
import { WordsProvider } from './Words';

export async function PublishedWords({ page, children }: { page: string; children: React.ReactNode }): Promise<React.ReactElement> {
  // A failed read draws the design's own words, as the part's own page does for a visitor.
  const words = (await readPublishedWords(page)) ?? {};
  return <WordsProvider page={page} words={words} edit={false}>{children}</WordsProvider>;
}
