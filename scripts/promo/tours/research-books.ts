/**
 * THE LIBRARY: a costume book goes on the shelf, a plain question finds the
 * passage, and the answer says which page it came from.
 *
 * The book is written for this video (book.ts makes the PDF) and says on its
 * first page that it is a sample. The search is the library's own word match,
 * not a model, and the tour never presses "Write", so nothing is spent.
 *
 * The question's words are on page two only, so the passage is one row and the
 * page it cites is not simply the first one.
 */
import {
  book, caption, card, click, defineTour, highlight, pause, remember, scrollTo, testId, type, upload, waitCount, waitFor,
} from '../tour';

import { END_CARD } from './common';

export const BOOK_FILE = 'Costume notes (sample).pdf';
export const BOOK_TITLE = 'Costume notes (sample)';
export const QUESTION = 'farthingale hoops';

export const BOOK_PAGES: readonly string[] = [
  'Costume notes (sample). A short book written for a demonstration video. It is not a real publication and '
    + 'nothing in it is quoted from one.\n\nLinen was the everyday cloth of a working wardrobe: washed often, worn '
    + 'next to the skin, and kept under wool.',
  'The farthingale. A farthingale is a hooped underskirt worn under a gown. Hoops of cane or whalebone, sewn into '
    + 'channels in the cloth, hold the skirt out from the hips, and the gown is cut to sit over it.\n\nIn a fitting the '
    + 'hoops are set first and the hem is marked last.',
  'The ruff. A ruff is a pleated collar of starched linen, set in figure-of-eight folds with heated irons and pinned '
    + 'in place each morning.\n\nA deep ruff changes how an actor can turn the head, so it is fitted early.',
];

const ours = testId('research-book', { hasText: BOOK_TITLE });
const ourById = testId('research-book', { attr: { 'data-document': '{{bookId}}' } });
/** A passage of OUR book: `book:<document>:<passage>` (apps/api/src/research/sources.ts). */
const ourPassage = testId('research-point', { attrPrefix: { 'data-source': 'book:{{bookId}}:' } });

export const researchBooks = defineTour({
  id: 'research-books',
  title: 'Research: ask your own costume books',
  start: '/research',
  requires: [{
    kind: 'absent',
    target: ours,
    once: [testId('research-shelf-empty'), testId('research-book')],
    timeoutMs: 20_000,
    why: `remove "${BOOK_TITLE}" from the shelf first: an earlier run left it there`,
  }],
  steps: [
    card('Ask your library', 'Your own costume books, searched page by page'),
    caption('Add a costume book to the shelf: a PDF or a Word copy'),
    scrollTo(testId('research-shelf'), 'center'),
    pause(700),
    upload(testId('research-book-add'), book(BOOK_FILE, BOOK_PAGES)),
    waitFor(testId('research-book', { hasText: BOOK_TITLE, attr: { 'data-state': 'text' } }), 'visible', 60_000),
    remember(ours, 'data-document', 'bookId'),
    pause(900),
    caption('Ask a question in plain words'),
    scrollTo(testId('research-question'), 'center'),
    type(testId('research-question'), QUESTION),
    click(testId('research-search')),
    waitFor(testId('research-result'), 'visible', 30_000),
    click(testId('research-books-toggle', { attr: { 'aria-pressed': 'false' } })),
    waitFor(testId('research-books-toggle', { attr: { 'aria-pressed': 'true' } })),
    waitFor(ourPassage, 'visible', 30_000),
    scrollTo(ourPassage, 'center'),
    caption('The passage, and the page of the book it came from'),
    highlight(ourPassage, 2600),
    pause(900),
  ],
  cleanup: [
    click(testId('research-book-remove', { within: ourById })),
    waitCount(ourById, 0, 20_000),
  ],
  endCard: END_CARD,
});
