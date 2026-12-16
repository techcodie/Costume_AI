/**
 * Copies the teacher's stylesheet into the app WITHOUT CHANGING ITS LOOK.
 *
 *   node_modules/.bin/tsx scripts/studio-css.mts <the teacher's .html> apps/web/app/studio.css
 *
 * Every rule, value, colour, font and breakpoint is kept as written. Only
 * names change, and only so the copy cannot collide with the app's own CSS:
 *
 *   .tb            -> .sv-tb            every class
 *   --c            -> --sv-c            every custom property, declared or read
 *   @keyframes pop -> @keyframes sv-pop every animation name, and its uses
 *   :root / body   -> .sv-root          the page's own frame, which is ours
 *   * / button     -> inside .sv-own    element rules reach only the copied markup,
 *                                       never a screen of the app's inside it
 *
 * Rules for the prototype's own page chrome (its #jump list) are dropped: the
 * prototype stacks design options on one page, and that frame is not the design.
 *
 * No dependency: the file is one flat stylesheet of rules, @media blocks and
 * @keyframes, and a brace-and-quote scanner is all that reading it needs.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

/*
 * OPTIONS, for his later files (each gets its own class family so two of his
 * designs can sit on one page without touching each other):
 *   --prefix hb          the class family (default sv, the 30 November frame)
 *   --wrappers a|b|c     his page-level classes a bare-element rule may pass
 *                        through and still be fenced (default: the frame's)
 *   --fence-elements     every rule whose subject is a bare element (h1, td,
 *                        label…) reaches only his markup, not only *, button,
 *                        input… — for a file whose stylesheet styles headings
 *                        and tables directly
 * The page's stylesheet is the file's FIRST <style> block: a later one can sit
 * inside a script's string (the 30 November file's Word export carries one),
 * and is not the page's. A file whose styles are injected by its script is
 * read from a capture of the rendered page's styles, one block.
 *
 * Three more, for his 16 December Fashion Law Library, each off unless asked
 * (so every copy made before them comes out byte for byte as it was):
 *   --blocks 1,2         the <style> blocks to read, counted from 1 in the
 *                        file's order, joined in that order (default 1). His
 *                        law file's first block is the host page's reset, its
 *                        second his own design, its third a string inside his
 *                        script (the exported document's styles, not the page's)
 *   --light-only         his dark scheme is left out: an @media
 *                        (prefers-color-scheme: dark) block, and any selector
 *                        naming [data-theme=dark]. The app keeps its own themes
 *   --ids                ids are his names too: #toast -> #xx-toast, so his
 *                        #toast and #thread cannot style an element of the
 *                        app's that carries the same id (a stylesheet stays
 *                        loaded after the page that imported it is left)
 */
const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const toggle = (name: string): boolean => {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};
const PREFIX = flag('--prefix') ?? 'sv';
const WRAPPERS = flag('--wrappers');
const BLOCKS = (flag('--blocks') ?? '1').split(',').map((n) => Number(n.trim()));
const fenceAll = toggle('--fence-elements');
const lightOnly = toggle('--light-only');
const ownIds = toggle('--ids');
const [src, out] = args;
if (src === undefined || out === undefined || !/^[a-z]{2,4}$/.test(PREFIX) || BLOCKS.some((n) => !Number.isInteger(n) || n < 1)) {
  console.error('usage: studio-css.mts [--prefix xx] [--wrappers a|b] [--fence-elements] [--blocks 1,2] [--light-only] [--ids] <teacher.html> <out.css>');
  process.exit(2);
}

const html = readFileSync(src, 'utf8');
const styleBlocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1] ?? '');
if (styleBlocks.length === 0) throw new Error("no <style> block in the teacher's file");
const css = BLOCKS.map((n) => {
  const block = styleBlocks[n - 1];
  if (block === undefined) throw new Error(`the teacher's file has ${styleBlocks.length} <style> blocks, not ${n}`);
  return block;
}).join('\n');

/** Index just past the `}` matching the `{` at `from`, skipping strings and comments. */
function matchBrace(s: string, from: number): number {
  let depth = 0;
  for (let i = from; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === '"' || ch === "'") { i = s.indexOf(ch, i + 1); if (i < 0) throw new Error('unclosed string'); continue; }
    if (ch === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2) + 1; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}') { depth -= 1; if (depth === 0) return i + 1; }
  }
  throw new Error('unbalanced braces');
}

/** Index of the next `{` or `;` at the top level of a prelude. */
function preludeEnd(s: string, from: number): number {
  let paren = 0;
  for (let i = from; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === '"' || ch === "'") { i = s.indexOf(ch, i + 1); continue; }
    if (ch === '(') paren += 1;
    if (ch === ')') paren -= 1;
    if (paren === 0 && (ch === '{' || ch === ';')) return i;
  }
  return s.length;
}

const keyframes = new Set<string>();
for (const m of css.matchAll(/@keyframes\s+([\w-]+)/g)) keyframes.add(m[1] ?? '');

const prefixClasses = (sel: string): string => {
  let o = '';
  let quote: string | null = null;
  for (let i = 0; i < sel.length; i += 1) {
    const ch = sel[i] ?? '';
    if (quote !== null) { o += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; o += ch; continue; }
    if (ch === '.' && /[a-zA-Z_]/.test(sel[i + 1] ?? '')) { o += `.${PREFIX}-`; continue; }
    if (ownIds && ch === '#' && /[a-zA-Z_]/.test(sel[i + 1] ?? '')) { o += `#${PREFIX}-`; continue; }
    o += ch;
  }
  return o;
};

/** Split a selector list on top-level commas (not inside :is(), :not(), or strings). */
function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const ch = list[i];
    if (ch === '"' || ch === "'") { i = list.indexOf(ch, i + 1); continue; }
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { parts.push(list.slice(start, i)); start = i + 1; }
  }
  parts.push(list.slice(start));
  return parts;
}

const ELEMENT_ONLY = fenceAll
  ? /^(\*|[a-z][a-z0-9]*)(::?[a-z-]+(\([^)]*\))?)*$/
  : /^(\*|button|input|textarea|select|a|img|svg)$/;

/*
 * HIS FRAME WRAPS THE APP'S PAGES, so a rule of his that reaches a bare element
 * through the frame alone (`.main h3`) would restyle every page of the app.
 * Such a rule is fenced to his own markup: `.sv-main :where(.sv-own) h3`, the
 * same specificity, matching only inside what he drew.
 */
const WRAPPER = new RegExp(`^\\.${PREFIX}-(${WRAPPERS ?? 'root|stage|var|body|rt|main|v3|n|sk-[a-z]+|dk-[a-z]+|tone-[a-z]|sb-off|th-[a-z]+|ns-[a-z]+|nonum|glass'})$`);
const OWN = `${PREFIX}-own`;
function fenceBareSubject(sel: string): string {
  const parts = sel.split(/(\s*[>+~]\s*|\s+)/);
  const subject = parts[parts.length - 1] ?? '';
  if (subject === '' || new RegExp(`\\.${PREFIX}-|\\[|#`).test(subject)) return sel;
  const ancestors = parts.slice(0, -1).filter((p) => p.trim() !== '' && !/^\s*[>+~]\s*$/.test(p));
  if (ancestors.length === 0) return sel;
  const own = new RegExp(`\\.${PREFIX}-[\\w-]+`, 'g');
  const allWrappers = ancestors.every((a) => (a.match(own) ?? []).every((c) => WRAPPER.test(c)) && a.includes(`.${PREFIX}-`));
  if (!allWrappers) return sel;
  return `${parts.slice(0, -1).join('')}:where(.${OWN}) ${subject}`;
}

function scopeSelector(raw: string): string | null {
  const s = raw.trim();
  if (s === '#jump' || s.startsWith('#jump ')) return null;
  if (s === ':root' || s === 'body' || s === 'html') return `.${PREFIX}-root`;
  if (s === '*') return `:where(.${OWN}), :where(.${OWN}) *`;
  if (ELEMENT_ONLY.test(s)) return `:where(.${OWN}) ${s}`;
  const prefixed = prefixClasses(s);
  /* A selector that names no class of his at all (`td input`, `[data-tip]:hover::after`) would reach every
     table and every tooltip in the app: it reaches only inside his markup. With --ids, an id of his is his name too. */
  if (!prefixed.includes(`.${PREFIX}-`) && !(ownIds && prefixed.includes(`#${PREFIX}-`))) return `:where(.${OWN}) ${prefixed}`;
  return fenceBareSubject(prefixed);
}

/* --light-only: his dark scheme, which the app does not carry (it has its own themes). */
const DARK_MEDIA = /prefers-color-scheme\s*:\s*dark/;
const DARK_THEME = /\[data-theme\s*=\s*["']?dark["']?\]/;

const renameVars = (v: string): string => v.replace(/--([a-zA-Z_][\w-]*)/g, (_m, n: string) => `--${PREFIX}-${n}`);
const renameAnimations = (body: string): string =>
  body.replace(/(animation(?:-name)?\s*:)([^;}]*)/g, (_m, p: string, v: string) =>
    p + v.replace(/[a-zA-Z_][\w-]*/g, (w) => (keyframes.has(w) ? `${PREFIX}-${w}` : w)));

let rules = 0;
let dropped = 0;
let dark = 0;

function convert(s: string): string {
  let o = '';
  let i = 0;
  while (i < s.length) {
    const ws = /^\s*/.exec(s.slice(i))?.[0] ?? '';
    i += ws.length;
    if (i >= s.length) break;
    if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2) + 2; o += s.slice(i, e) + '\n'; i = e; continue; }
    const end = preludeEnd(s, i);
    const prelude = s.slice(i, end).trim();
    if (end >= s.length) break;
    if (s[end] === ';') { o += `${prelude};\n`; i = end + 1; continue; }
    const after = matchBrace(s, end);
    const inner = s.slice(end + 1, after - 1);
    if (prelude.startsWith('@keyframes')) {
      const name = prelude.replace(/^@keyframes\s+/, '').trim();
      o += `@keyframes ${PREFIX}-${name}{${renameVars(inner)}}\n`;
    } else if (lightOnly && prelude.startsWith('@media') && DARK_MEDIA.test(prelude)) {
      dark += 1;
    } else if (prelude.startsWith('@')) {
      o += `${prelude}{\n${convert(inner)}}\n`;
    } else {
      rules += 1;
      const selectors = splitSelectors(prelude);
      const light = lightOnly ? selectors.filter((sel) => !DARK_THEME.test(sel)) : selectors;
      const kept = light.map(scopeSelector).filter((x): x is string => x !== null);
      if (light.length === 0) dark += 1;
      else if (kept.length === 0) dropped += 1;
      else o += `${kept.join(',')}{${renameAnimations(renameVars(inner))}}\n`;
    }
    i = after;
  }
  return o;
}

const body = convert(css);
const md5 = createHash('md5').update(readFileSync(src)).digest('hex');
/* Said in the copy's own header only when an option above was used, so a copy made without them is unchanged. */
const asked = [
  BLOCKS.join(',') === '1' ? null : `<style> blocks ${BLOCKS.join(' and ')} of his file`,
  lightOnly ? 'his dark scheme left out (--light-only)' : null,
  ownIds ? `his ids named ${PREFIX}- too (--ids)` : null,
].filter((x): x is string => x !== null);
const header = `/* The teacher's design, copied by scripts/studio-css.mts from ${basename(src)} (md5 ${md5}).
   DO NOT EDIT BY HAND: re-run the script. Only names are changed (${PREFIX}- prefix); every value is his.`
  + (asked.length === 0 ? '' : `\n   Read: ${asked.join('; ')}.\n   Made with: npx tsx scripts/studio-css.mts ${process.argv.slice(2).join(' ')}`) + ' */\n';
writeFileSync(out, header + body);
console.log(`wrote ${out}: ${rules} rules, ${dropped} dropped (prototype chrome), ${keyframes.size} keyframes renamed`
  + (lightOnly ? `, ${dark} dark-scheme rules and blocks left out` : ''));
