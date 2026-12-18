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
 *
 * And the controls marked so are read from the source: a mark on a control
 * whose handler writes, sends or leaves the page is the one way to break the
 * rule, so the obvious shapes of that are refused here — and the scan is shown
 * failing on one first, so a green run means it looked.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUARDED_EVENTS, guardEvent, leftLine, unshownLine } from '../lib/site-words';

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

describe('what Live editing says about the frame', () => {
  it('says saved texts it has not drawn are not shown in this view, and never that the design changed', () => {
    expect(unshownLine(0)).toBe('');
    const one = unshownLine(1);
    const many = unshownLine(3);
    expect(one).toBe('1 saved text is not shown in this view of the page (for example inside a dialog, another tab or a later step); it is kept as saved.');
    expect(many).toBe('3 saved texts are not shown in this view of the page (for example inside a dialog, another tab or a later step); they are kept as saved.');
    for (const line of [one, many]) expect(line).not.toMatch(/design|no longer/i);
  });

  it('says the page left edit mode, and how many unsaved changes went with it', () => {
    expect(leftLine(0)).toBe('The page left edit mode: it reloaded or opened another page, so it is no longer the page being edited here. Reopen it to go on editing.');
    expect(leftLine(1)).toContain(' 1 unsaved change was lost with it.');
    expect(leftLine(4)).toContain(' 4 unsaved changes were lost with it.');
  });
});

/* ── the marks, read from the source ── */

const ROOT = join(__dirname, '..');
const tsx = (dir: string): string[] => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? tsx(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []);

/** A handler that obviously does more than change what is shown: it writes, sends, pays, or leaves the page. */
const ACTS = /\b(?:send|save|publish|remove|removeBook|decide|order|book|pay|start|upload|toggle|toggleSave|people|api|fetch|startAndPay|closeJob|ask|write|exportAs|download|printDocument)\s*\(|'(?:POST|PUT|PATCH|DELETE)'|router\.|location\.|window\.open|history\.push/;

/** The onClick of every opening tag carrying `data-w-view`, as written: the handler's text, braces balanced. */
function markedHandlers(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/<[A-Za-z][\w.]*\s+data-w-view\b/g)) {
    const at = src.indexOf('onClick={', m.index);
    // The handler must be this tag's: no other tag opens between the mark and it.
    if (at < 0 || /<[A-Za-z]/.test(src.slice((m.index ?? 0) + 1, at))) { out.push(''); continue; }
    let depth = 0;
    let end = at + 'onClick='.length;
    for (; end < src.length; end += 1) {
      const c = src[end];
      if (c === '{') depth += 1;
      else if (c === '}') { depth -= 1; if (depth === 0) break; }
    }
    out.push(src.slice(at, end + 1));
  }
  return out;
}

describe('a control marked as only changing what is shown', () => {
  it('is found by the scan when it obviously acts (the scan can fail)', () => {
    const planted = `<button data-w-view type="button" onClick={() => { void order('cod'); }}>Buy now</button>
      <button data-w-view type="button" onClick={() => router.push('/discussion')}>Discussion room</button>
      <button data-w-view type="button" onClick={() => setOpen(true)}>Open</button>`;
    const found = markedHandlers(planted).filter((h) => ACTS.test(h));
    expect(found).toHaveLength(2);
  });

  it('never has a handler that writes, sends, pays or leaves the page, anywhere in the app', () => {
    const files = [...tsx('app'), ...tsx('components')];
    let marked = 0;
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      if (!src.includes('data-w-view')) continue;
      for (const h of markedHandlers(src)) {
        marked += 1;
        if (h !== '' && ACTS.test(h)) bad.push(`${f}: ${h.slice(0, 120)}`);
      }
    }
    // Non-vacuous: the designed pages mark their tabs, steps and dialogs by the dozen.
    expect(marked).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
