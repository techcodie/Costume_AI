/**
 * A MOOD BOARD for the character the Scene Studio tour met: a board is made,
 * and drawn references go onto it one at a time.
 *
 * Every picture is an illustration drawn by scripts/demo-art.mts, and the last
 * caption says so. No photograph of anybody's work appears in a promo.
 *
 * Needs JUNO in the account's roster (record scene-studio first, in the same
 * account), the pictures consent form already agreed to BY A PERSON — the
 * recorder never agrees on anybody's behalf — and no board of this name yet.
 * The page has no way to delete a board, so a re-recording needs it removed
 * another way, or the name below changed.
 */
import {
  art, caption, card, click, defineTour, pause, role, scrollTo, select, testId, type, upload, waitCount, waitFor,
  type FileSpec,
} from '../tour';

import { CHARACTER, END_CARD } from './common';

export const BOARD_NAME = 'Juno: evening looks (sample)';

const board = testId('moodboards-board', { attr: { 'data-board-name': BOARD_NAME } });
const loaded = [testId('moodboards-empty'), testId('moodboards-board')];

/** Four drawings, from the script's own wardrobe: the emerald silk, the oversized oxford shirt, the evening palette, a stripe. */
export const PICTURES: readonly FileSpec[] = [
  art('emerald-silk.png', { draw: 'fabricCard', cloth: '#1f6f4a', weave: 'silk' }),
  art('oxford-shirt.png', { draw: 'garmentCard', look: { garment: 'shirt', cloth: '#c9d6e3', trim: '#8a9bb0' } }),
  art('evening-palette.png', {
    draw: 'moodTile',
    palette: ['#1f6f4a', '#13263f', '#c8a14a', '#e9e2d2'],
    look: { garment: 'dress', cloth: '#1f6f4a', weave: 'silk' },
  }),
  art('chalk-stripe.png', { draw: 'patternCard', ground: '#e9e2d2', ink: '#1b2a3a', motif: 'stripe' }),
];

export const moodboard = defineTour({
  id: 'moodboard',
  title: 'Mood boards: references for a character',
  start: '/moodboards',
  requires: [
    {
      kind: 'present',
      target: role('option', CHARACTER, testId('moodboards-new-character')),
      state: 'attached',
      timeoutMs: 20_000,
      why: `${CHARACTER} must be in this account's cast: record the scene-studio tour first, signed in as the same account`,
    },
    {
      // Asked of the app, not read off the page: the board list is rendered on the server, and the consent form
      // appears only once the browser has fetched this answer, so the page's own signal would be a stand-in.
      kind: 'answer',
      path: '/api/reference-consent',
      expect: { accepted: true },
      timeoutMs: 20_000,
      why: 'the pictures consent form has not been agreed to: sign in as the promo account once and agree to it yourself. The recorder never agrees on anybody\'s behalf',
    },
    {
      kind: 'absent',
      target: board,
      once: loaded,
      timeoutMs: 20_000,
      why: `a board named "${BOARD_NAME}" already exists from an earlier run: remove it, or change BOARD_NAME`,
    },
  ],
  setup: [waitFor(testId('moodboards-page', { attr: { 'data-hydrated': 'true' } }), 'attached', 20_000)],
  steps: [
    card('Mood boards', 'Gather the references for every character'),
    caption('Start a board for a character'),
    scrollTo(testId('moodboards-create'), 'center'),
    type(testId('moodboards-new-name'), BOARD_NAME),
    select(testId('moodboards-new-character'), CHARACTER),
    click(testId('moodboards-create-submit')),
    waitFor(board, 'visible', 20_000),
    scrollTo(board, 'start'),
    caption('Add your references, one picture at a time'),
    ...PICTURES.flatMap((file, i) => [
      upload(testId('moodboards-file-input', { within: board }), file),
      waitCount(testId('moodboards-image', { within: board }), i + 1, 30_000),
      pause(500),
    ]),
    caption('Every picture on this board is a drawn sample'),
    pause(2000),
  ],
  endCard: END_CARD,
  leavesBehind: `the board "${BOARD_NAME}", which the app has no way to delete; the next take needs a new promo account `
    + '(scene-studio recorded there first, and the pictures consent agreed to by a person) or a new BOARD_NAME',
});
