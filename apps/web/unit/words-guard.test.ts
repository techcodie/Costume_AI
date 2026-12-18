/**
 * A PAGE IN LIVE EDITING DOES NOTHING BUT SHOW ITS WORDS (lib/site-words.ts
 * guardEvent; components/site/Words.tsx).
 *
 * The frame is the admin's real page. Before this rule only clicks on links
 * and on the texts were stopped, so "Buy now · cash on delivery" placed a real
 * order, Send sent a real enquiry and Reset deleted a size chart. These pin
 * the rule where it is decided: every way a page can be made to act is
 * refused, typing reaches a text and nothing around it, and only a control the
 * page marks as changing what is shown works.
 */
import { describe, expect, it } from 'vitest';

import { GUARDED_EVENTS, guardEvent } from '../lib/site-words';

const KEYS = new Set(['keydown', 'keyup', 'keypress']);

describe('a page being edited', () => {
  it('refuses every press, submit and change that lands on the page itself', () => {
    for (const type of ['click', 'dblclick', 'auxclick', 'submit', 'input', 'change', 'beforeinput', 'paste', 'cut', 'drop', 'dragstart']) {
      expect(guardEvent(type, '', 'page'), type).toBe('refuse');
    }
    // Enter and Space press what has the focus; the resulting click is refused too, but the key is never handed on.
    expect(guardEvent('keydown', 'Enter', 'page')).toBe('refuse');
    expect(guardEvent('keydown', ' ', 'page')).toBe('refuse');
  });

  it('lets nothing on the page hear an event, except Tab and Escape', () => {
    for (const type of GUARDED_EVENTS) {
      for (const place of ['page', 'field', 'link'] as const) {
        expect(guardEvent(type, 'a', place), `${type} on ${place}`).not.toBe('let');
      }
    }
    for (const type of KEYS) {
      for (const place of ['page', 'field', 'link'] as const) {
        expect(guardEvent(type, 'Tab', place), `${type} Tab on ${place}`).toBe('let');
        expect(guardEvent(type, 'Escape', place), `${type} Escape on ${place}`).toBe('let');
      }
    }
  });

  it('keeps what the browser does for a reader: a scroll, a caret, a selection', () => {
    expect(guardEvent('keydown', ' ', 'page', true)).toBe('stop');
    expect(guardEvent('keydown', 'ArrowDown', 'page')).toBe('stop');
    expect(guardEvent('mousedown', '', 'page')).toBe('stop');
    expect(guardEvent('pointerdown', '', 'page')).toBe('stop');
  });

  it('never lets the page’s own fields be typed in, chosen, ticked or focused by a press', () => {
    for (const type of ['keydown', 'keypress', 'beforeinput', 'input', 'change', 'paste', 'cut', 'drop', 'click', 'mousedown']) {
      expect(guardEvent(type, 'a', 'field'), type).toBe('refuse');
    }
    expect(guardEvent('keydown', 'Enter', 'field')).toBe('refuse');
  });

  it('never follows a link, by a press, a middle press, Enter or a drag', () => {
    for (const type of ['click', 'auxclick', 'dragstart']) expect(guardEvent(type, '', 'link'), type).toBe('refuse');
    expect(guardEvent('keydown', 'Enter', 'link')).toBe('refuse');
  });

  it('lets a text be typed in, and nothing around it hear it', () => {
    // A press on a text never presses the button or follows the link it sits in.
    expect(guardEvent('click', '', 'text')).toBe('refuse');
    expect(guardEvent('auxclick', '', 'text')).toBe('refuse');
    // Enter finishes the text rather than submitting or pressing anything.
    expect(guardEvent('keydown', 'Enter', 'text')).toBe('finish');
    // Typing goes on (the browser types), and the page never hears the key.
    expect(guardEvent('keydown', 'o', 'text')).toBe('stop');
    expect(guardEvent('keydown', ' ', 'text')).toBe('stop');
    expect(guardEvent('beforeinput', '', 'text')).toBe('stop');
    expect(guardEvent('mousedown', '', 'text')).toBe('stop');
    // The text's own listeners take these (and stop them there): Words.tsx EditableText.
    expect(guardEvent('input', '', 'text')).toBe('let');
    expect(guardEvent('paste', '', 'text')).toBe('let');
  });

  it('lets a control marked as only changing what is shown work, and still never sends a form', () => {
    for (const type of ['click', 'mousedown', 'pointerdown', 'keyup']) expect(guardEvent(type, '', 'view'), type).toBe('let');
    expect(guardEvent('keydown', 'Enter', 'view')).toBe('let');
    expect(guardEvent('submit', '', 'view')).toBe('refuse');
  });
});
