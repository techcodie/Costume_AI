'use client';

/**
 * A LONG TEXT WITH FORMATTING, in sir's page editor (components/cms/pages/PageEditor.tsx):
 * he asked for "an HTML editor" to set fonts and some formatting in his page text.
 *
 * The field is the browser's own editor (`contentEditable`) with a toolbar: font,
 * size, bold, italic, underline, colour, link, bulleted and numbered lists,
 * subheading, alignment, and Clear formatting. The toolbar uses the browser's
 * editing commands; what is kept is only what lib/rich-text.ts `walkRich` reads
 * back out of the DOM on every input, so anything it does not know (pasted
 * markup, a dropped picture) is kept as words or not at all. A paste is plain
 * text. Each change hands the page its words and its formatting, so the live
 * preview follows as he types.
 *
 * Uncontrolled: the starting content is set once, when the field mounts, from
 * our own escaping serialiser (`richToHtml`). The page keys each field by its
 * section's minted id, never by its content (a field keyed by what is typed
 * into it loses focus at the first keystroke), and Discard mints new ids,
 * so a field starts again from what was saved.
 */
import { useEffect, useId, useRef, useState } from 'react';

import {
  FONTS, FONT_KEYS, SIZES, SIZE_KEYS, docOfPlain, fontKeyOf, isPlainDoc, linkOk, richPlain, richToHtml, sizeKeyOf, walkRich,
  type FontKey, type RichDoc, type RichValue, type SizeKey,
} from '../../lib/rich-text';
import { cx } from './format';
import { FormModal, useLayer } from './layer';

/** A face no font has. "Site font" applies it through the browser's command and then takes it off again (`unmark`). */
const MARK = 'cms-rt-mark';
/** The browser's size command takes only 1–7; 7 marks the words, then `unmark` gives them the size from the list. */
const SIZE_MARK = '7';
const LINK_RULE = 'A link is an address on this site (starting with /), or an http, mailto or # link.';

interface Tools { b: boolean; i: boolean; u: boolean; ul: boolean; ol: boolean; h3: boolean; font: FontKey | ''; size: SizeKey | '' }
const NONE: Tools = { b: false, i: false, u: false, ul: false, ol: false, h3: false, font: '', size: '' };
const sameTools = (a: Tools, b: Tools): boolean => (Object.keys(a) as (keyof Tools)[]).every((k) => a[k] === b[k]);

/** The browser's editing commands, which it still runs in an editable element; deprecated in name only. */
function command(name: string, value?: string): void {
  document.execCommand(name, false, value);
}
function commandState(name: string): boolean {
  try {
    return document.queryCommandState(name);
  } catch {
    return false;
  }
}

/** What the toolbar shows for the words at the caret: the styling of the elements around it, up to the field. */
function toolsAt(root: HTMLElement, node: Node): Tools {
  const t: Tools = { ...NONE, b: commandState('bold'), i: commandState('italic'), u: commandState('underline') };
  let fontSeen = false;
  let sizeSeen = false;
  for (let n: Node | null = node; n !== null && n !== root; n = n.parentNode) {
    if (!(n instanceof HTMLElement)) continue;
    const family = n.style.fontFamily || (n.getAttribute('face') ?? '');
    if (!fontSeen && family !== '') { fontSeen = true; t.font = fontKeyOf(family) ?? ''; }
    if (!sizeSeen && n.style.fontSize !== '') { sizeSeen = true; t.size = sizeKeyOf(n.style.fontSize) ?? ''; }
    if (n.tagName === 'H3') t.h3 = true;
    if (!t.ul && !t.ol && (n.tagName === 'UL' || n.tagName === 'OL')) { t.ul = n.tagName === 'UL'; t.ol = n.tagName === 'OL'; }
  }
  return t;
}

/** Replaces the marker a font or size command left on the selected words with the real value (or none). */
function unmark(root: HTMLElement, what: 'font' | 'size', value: string): void {
  for (const n of Array.from(root.querySelectorAll<HTMLElement>('span, font'))) {
    if (what === 'size') {
      if (n.getAttribute('size') !== SIZE_MARK && !/xxx-large$/.test(n.style.fontSize)) continue;
      n.removeAttribute('size');
      n.style.fontSize = value;
    } else {
      if (n.style.fontFamily.replace(/["']/g, '').trim() !== MARK && n.getAttribute('face') !== MARK) continue;
      n.removeAttribute('face');
      n.style.fontFamily = value;
    }
    if (n.getAttribute('style') === '') n.removeAttribute('style');
  }
}

function ToolBtn({ label, title, pressed, onClick, testId, children }: {
  label: string; title?: string; pressed?: boolean; onClick: () => void; testId?: string; children: React.ReactNode;
}): React.ReactElement {
  return (
    <button type="button" className={cx(pressed === true ? 'btn g sm on' : 'btn g sm')} aria-label={label} title={title ?? label}
      aria-pressed={pressed} data-testid={testId}
      // The words stay selected in the field while a button is pressed.
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );
}

export function RichField({ l, text, rich, onChange, testId }: {
  l: string; text: string; rich: RichDoc | undefined; onChange: (v: RichValue) => void; testId?: string;
}): React.ReactElement {
  const { open, toast } = useLayer();
  const lid = useId();
  const ref = useRef<HTMLDivElement | null>(null);
  const colourRef = useRef<HTMLInputElement | null>(null);
  /** The last selection inside this field: a toolbar control puts it back before acting on it. */
  const range = useRef<Range | null>(null);
  const changed = useRef(onChange);
  const [tools, setTools] = useState<Tools>(NONE);
  useEffect(() => { changed.current = onChange; });

  // Once, on mount: the field's starting content. Later values come FROM this field, so they are not written back.
  const [start] = useState(() => richToHtml(rich ?? docOfPlain(text)));
  useEffect(() => {
    const el = ref.current;
    // Our own serialiser's output: every word escaped, every tag and style from lib/rich-text.ts's lists.
    if (el !== null) el.innerHTML = start === '' ? '<p><br></p>' : start;
  }, [start]);

  const emit = (): void => {
    const el = ref.current;
    if (el === null) return;
    const doc = walkRich(el);
    changed.current({ text: richPlain(doc), rich: isPlainDoc(doc) ? undefined : doc });
  };

  useEffect(() => {
    const onSelection = (): void => {
      const el = ref.current;
      const s = document.getSelection();
      if (el === null || s === null || s.rangeCount === 0) return;
      const r = s.getRangeAt(0);
      if (!el.contains(r.commonAncestorContainer)) return;
      range.current = r.cloneRange();
      const next = toolsAt(el, r.startContainer);
      setTools((t) => (sameTools(t, next) ? t : next));
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  /** Focus the field with its last selection back in place, and run a command on it. */
  const run = (name: string, value?: string): HTMLDivElement | null => {
    const el = ref.current;
    if (el === null) return null;
    el.focus({ preventScroll: true });
    const r = range.current;
    const s = window.getSelection();
    if (r !== null && s !== null && el.contains(r.commonAncestorContainer)) {
      s.removeAllRanges();
      s.addRange(r);
    }
    command('styleWithCSS', 'true');
    command(name, value);
    // The command moved the words it acted on, and the range kept above still points where they were. Keep the
    // selection it left now, not when the browser's `selectionchange` arrives: a font picked straight after Bold
    // otherwise found no words and was refused.
    const after = window.getSelection();
    if (after !== null && after.rangeCount > 0 && el.contains(after.getRangeAt(0).commonAncestorContainer)) {
      range.current = after.getRangeAt(0).cloneRange();
    }
    return el;
  };
  const act = (name: string, value?: string): void => {
    if (run(name, value) !== null) emit();
  };
  const hasWords = (): boolean => {
    const r = range.current;
    return r !== null && !r.collapsed && ref.current?.contains(r.commonAncestorContainer) === true;
  };

  const setFont = (k: FontKey | ''): void => {
    if (!hasWords()) { toast('Select the words first, then pick a font.'); return; }
    const el = run('fontName', k === '' ? MARK : FONTS[k].stack);
    if (el === null) return;
    if (k === '') unmark(el, 'font', '');
    emit();
  };
  const setSize = (k: SizeKey | ''): void => {
    if (!hasWords()) { toast('Select the words first, then pick a size.'); return; }
    const el = run('fontSize', SIZE_MARK);
    if (el === null) return;
    unmark(el, 'size', k === '' ? '' : SIZES[k].css);
    emit();
  };
  const setColour = (hex: string): void => {
    if (!hasWords()) { toast('Select the words first, then pick a colour.'); return; }
    act('foreColor', hex);
  };
  const colourNow = useRef(setColour);
  useEffect(() => { colourNow.current = setColour; });
  // The colour is applied when the picker is closed (`change`), not on every step of dragging through it.
  useEffect(() => {
    const input = colourRef.current;
    if (input === null) return;
    const onPick = (): void => colourNow.current(input.value);
    input.addEventListener('change', onPick);
    return () => input.removeEventListener('change', onPick);
  }, []);

  const askLink = (): void => {
    const el = ref.current;
    if (el === null) return;
    let r = range.current;
    const at = r === null ? null : (r.startContainer instanceof Element ? r.startContainer : r.startContainer.parentElement)?.closest('a') ?? null;
    const a = at !== null && el.contains(at) ? at : null;
    // A caret inside a link edits that link.
    if (r !== null && r.collapsed && a !== null) {
      r = document.createRange();
      r.selectNodeContents(a);
      range.current = r;
    }
    if (r === null || r.collapsed) { toast('Select the words to link first.'); return; }
    open(
      <FormModal title="Link" sub="An address on this site (starting with /), an http or mailto address, or a # link. Leave it empty to take the link off."
        fields={[{ k: 'href', l: 'Address', ph: '/consult or https://…' }]} vals={{ href: a?.getAttribute('href') ?? '' }} label="Apply" testId="cms-rt-link"
        save={async (o) => {
          const href = String(o['href'] ?? '').trim();
          if (href === '') { act('unlink'); return null; }
          if (!linkOk(href)) return LINK_RULE;
          act('createLink', href);
          return null;
        }} />,
    );
  };

  return (
    <div className={cx('rt-f')}>
      {/* Not a <label for>: the field is not a form control. Clicking the name still puts the caret in it. */}
      <label className={cx('fl')} id={lid} onClick={() => ref.current?.focus()}>{l}</label>
      <div className={cx('rt-bar')} role="toolbar" aria-label={`Formatting: ${l}`}>
        <select aria-label="Font" value={tools.font} data-testid="rt-font" onChange={(e) => setFont(FONT_KEYS.find((k) => k === e.target.value) ?? '')}>
          <option value="">Site font</option>
          {FONT_KEYS.map((k) => <option key={k} value={k}>{FONTS[k].label}</option>)}
        </select>
        <select aria-label="Text size" value={tools.size} data-testid="rt-size" onChange={(e) => setSize(SIZE_KEYS.find((k) => k === e.target.value) ?? '')}>
          <option value="">Normal size</option>
          {SIZE_KEYS.map((k) => <option key={k} value={k}>{SIZES[k].label}</option>)}
        </select>
        <ToolBtn label="Bold" pressed={tools.b} onClick={() => act('bold')} testId="rt-bold"><b>B</b></ToolBtn>
        <ToolBtn label="Italic" pressed={tools.i} onClick={() => act('italic')} testId="rt-italic"><i>I</i></ToolBtn>
        <ToolBtn label="Underline" pressed={tools.u} onClick={() => act('underline')} testId="rt-underline"><u>U</u></ToolBtn>
        <input ref={colourRef} type="color" aria-label="Text colour" title="Text colour" defaultValue="#6a4fd0" data-testid="rt-colour" />
        <ToolBtn label="Link" onClick={askLink} testId="rt-link">Link</ToolBtn>
        <ToolBtn label="Bulleted list" pressed={tools.ul} onClick={() => act('insertUnorderedList')} testId="rt-ul">• List</ToolBtn>
        <ToolBtn label="Numbered list" pressed={tools.ol} onClick={() => act('insertOrderedList')} testId="rt-ol">1. List</ToolBtn>
        <ToolBtn label="Subheading" pressed={tools.h3} onClick={() => act('formatBlock', tools.h3 ? 'p' : 'h3')} testId="rt-h3">Subheading</ToolBtn>
        <ToolBtn label="Align left" onClick={() => act('justifyLeft')} testId="rt-left">Left</ToolBtn>
        <ToolBtn label="Align centre" onClick={() => act('justifyCenter')} testId="rt-center">Centre</ToolBtn>
        <ToolBtn label="Align right" onClick={() => act('justifyRight')} testId="rt-right">Right</ToolBtn>
        <ToolBtn label="Clear formatting" title="Clear formatting from the selected words" onClick={() => act('removeFormat')} testId="rt-clear">Clear formatting</ToolBtn>
      </div>
      <div ref={ref} className={cx('rt-ed')} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-labelledby={lid}
        data-testid={testId}
        onFocus={() => command('defaultParagraphSeparator', 'p')}
        onInput={emit}
        onPaste={(e) => {
          // Plain text only: a paste from a web page or a document brings its words, not its markup.
          e.preventDefault();
          const words = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
          if (words !== '') command('insertText', words);
        }}
        onDrop={(e) => e.preventDefault()} />
    </div>
  );
}
