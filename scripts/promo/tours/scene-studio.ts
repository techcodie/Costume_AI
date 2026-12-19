/**
 * SCENE STUDIO: an invented screenplay goes in, its breakdown comes out.
 *
 * Everything filmed here is the parser's work, read by rules, and the captions
 * say so. Nothing calls a model, so nothing is spent.
 *
 * Needs a production with no script yet — a fresh promo account has one — or
 * the requirement refuses before anything is filmed.
 */
import {
  caption, card, click, defineTour, fixture, highlight, only, pause, scrollTo, testId, upload, waitFor,
} from '../tour';

import { CHARACTER, END_CARD, SCRIPT_FIXTURE } from './common';

/**
 * The one scene the tour opens, by the parser's own attributes on the card:
 * JUNO speaks in four scenes and exactly one of them is an interior by day.
 * promo-tour.test.ts checks that against the script's hand-written truth, and
 * strict mode refuses at recording time if the page ever shows two.
 */
export const OPENED_SCENE = { 'data-tod': 'day', 'data-int-ext': 'int' } as const;

const studioReady = testId('scene-studio', { attr: { 'data-hydrated': 'true' } });

export const sceneStudio = defineTour({
  id: 'scene-studio',
  title: 'Scene Studio: from a screenplay to a breakdown',
  start: '/scene',
  requires: [{
    kind: 'present',
    target: testId('empty'),
    state: 'visible',
    timeoutMs: 20_000,
    why: 'Scene Studio must be empty: sign in to a production with no script yet (a new promo account has one)',
  }],
  // The upload's change event fires into nothing before React hydrates (tests/scene-studio.spec.ts).
  setup: [waitFor(studioReady, 'attached', 20_000)],
  steps: [
    card('Scene Studio', 'From a screenplay to a scene-by-scene breakdown'),
    caption('Drop in a screenplay: PDF, Final Draft or Fountain'),
    pause(900),
    upload(testId('file-input'), fixture(SCRIPT_FIXTURE)),
    waitFor(testId('scene-count'), 'visible', 60_000),
    caption('Every scene, with its pages, its length and who speaks'),
    highlight(testId('scene-count'), 1800),
    scrollTo(testId('scene-strip'), 'start'),
    pause(1400),
    caption('Read by fixed rules: the same script always gives the same breakdown'),
    scrollTo(testId('cast-filter'), 'center'),
    pause(600),
    click(testId('cast-filter-chip', { attr: { 'data-key': CHARACTER } })),
    waitFor(testId('cast-filter', { attr: { 'data-selected': CHARACTER } })),
    caption('Pick a character to see the scenes they speak in'),
    pause(1400),
    click(testId('scene-card', { attr: OPENED_SCENE })),
    waitFor(testId('scene-panel')),
    only('reel', scrollTo(testId('scene-panel'), 'start')),
    caption('Open a scene to read it, with their lines marked'),
    pause(2600),
  ],
  endCard: END_CARD,
  leavesBehind: 'the sample script in its production; the next take needs a production with no script yet, which a new promo account has',
});
