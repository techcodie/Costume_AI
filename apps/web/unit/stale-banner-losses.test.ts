/**
 * The re-parse preview shows EVERYTHING the API says would detach: analyses,
 * outfits, garment choices, any other saved record, and each edit by name. The
 * numbers used to reach the browser and stop there, so a person saw only the
 * analyses. tests/scene-studio.spec.ts reads the panel from the real preview.
 */
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { WhatWouldBeLost } from '../components/StaleBanner';

type Losses = ComponentProps<typeof WhatWouldBeLost>['preview'];
const none: Losses = { analysesLosingTheirScene: 0, recordsLosingTheirScene: [], operationsLosingTheirScene: [] };
const render = (losses: Partial<Losses>): string => renderToStaticMarkup(createElement(WhatWouldBeLost, { preview: { ...none, ...losses } }));
/** The words one line says, or null when the line is not there. */
const line = (html: string, id: string): string | null => {
  const at = html.indexOf(`data-testid="${id}"`);
  return at === -1 ? null : html.slice(html.indexOf('>', at) + 1, html.indexOf('</li>', at)).replace(/<[^>]+>/g, '');
};

describe('what a re-parse would disconnect', () => {
  it('says nothing when nothing would be lost', () => {
    expect(render({})).toBe('');
  });

  it('counts analyses, outfits, garment choices and every other record, each once', () => {
    const html = render({
      analysesLosingTheirScene: 5,
      recordsLosingTheirScene: [
        { table: 'scene_analyses', rows: 5 }, { table: 'costume_looks', rows: 3 }, { table: 'garment_choices', rows: 1 },
        { table: 'scene_research_scenes', rows: 2 }, { table: 'a_table_added_later', rows: 4 },
      ],
    });
    expect(line(html, 'preview-orphaned')).toBe('5 paid analyses');
    expect(line(html, 'preview-lost-outfits')).toBe('3 outfit descriptions');
    expect(line(html, 'preview-lost-garments')).toBe('1 garment choice');
    expect(line(html, 'preview-lost-others')).toBe('6 other saved records');
    expect(line(html, 'preview-lost-edits')).toBeNull();
  });

  it('lists each edit by name, and never an internal key', () => {
    const html = render({
      operationsLosingTheirScene: [
        { seq: 2, pointsAt: 'f1', named: 'INT. WAR ROOM - DAY', says: 'tags an element in this scene' },
        { seq: 7, pointsAt: 'p:0a1b2c', named: 'p:0a1b2c', says: 'starts a story day at this scene' },
      ],
    });
    expect(html).toContain('<b>2</b> edits');
    expect(html).toContain('<li>INT. WAR ROOM - DAY: tags an element in this scene</li>');
    expect(html).toContain('<li>starts a story day at this scene</li>');
    expect(html).not.toContain('p:0a1b2c');
  });

  it('shows a loss that only one kind of record has', () => {
    expect(line(render({ recordsLosingTheirScene: [{ table: 'garment_choices', rows: 2 }] }), 'preview-lost-garments')).toBe('2 garment choices');
  });
});
