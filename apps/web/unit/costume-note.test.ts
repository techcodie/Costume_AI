/**
 * THE CHARACTER PLOT'S COSTUME NOTE CARRIES THE MODEL MARK (0233 review).
 *
 * A marker applied to part of a cell is worse than none: the garments say a
 * model named them, so an unmarked sentence under them reads as the designer's.
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CostumeNote, ModelGarmentsNote } from '../lib/breakdown-export';
import { MODEL_GARMENTS, MODEL_NOTE } from '../lib/model-marks';

// The unit run compiles JSX the classic way (the app's tsconfig leaves JSX to Next), which calls a global React.
(globalThis as { React?: typeof React }).React = React;
const { createElement } = React;

describe('CostumeNote', () => {
  it('opens with the model mark, on the row, before the note itself', () => {
    // The control: the garments' mark renders here, so a missing mark below is the note's, not the renderer's.
    expect(renderToStaticMarkup(createElement(ModelGarmentsNote))).toContain(MODEL_GARMENTS);
    const html = renderToStaticMarkup(createElement(CostumeNote, { note: 'Collar up against the rain.' }));
    expect(html).toContain('data-testid="bd-note"');
    expect(html).toMatch(new RegExp(`data-testid="bd-note-model">${MODEL_NOTE}:</span>.*Collar up against the rain\\.`));
  });
});
