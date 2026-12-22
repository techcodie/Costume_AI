/**
 * WHAT THE NO-BREAK SWEEP CALLS A BREAK, AND HOW IT REPORTS ONE (sweep/no-break-sweep.spec.ts).
 *
 * Pure: no Playwright and no browser in it, so the unit tests in `unit/no-break-verdict.test.ts` hold the rules
 * that decide what a console line means and what an element is excused for. The sweep itself cannot run where
 * these were written (no browser, no database), so whatever can be decided without one is decided here, tested.
 *
 * ── EVERY EXCUSE IS DATA WITH A REASON ──
 *
 * A console error is a finding unless an entry in CONSOLE_ALLOWED names it and says why. The list starts EMPTY.
 * A clipped element is a finding unless a rule in CLIP_EXCUSES covers it; the browser half (tests/cut-off.ts
 * `clippedText`) applies only the rules it is handed from this list, and counts what each one excused, so an
 * excuse that starts swallowing real breaks shows up as a number in the run's output.
 *
 * ── A HYDRATION ERROR IS NEVER EXCUSED ──
 *
 * It is classified before the allowlist is read, so no entry can match it away; the unit test also refuses any
 * allowlist pattern that would match one of the messages React prints for it.
 */

export type FindingKind =
  | 'page-overflow' | 'cut-off' | 'clipped-text' | 'menu-scrolls' | 'pageerror' | 'console' | 'hydration' | 'http-5xx'
  | 'not-ready' | 'blank' | 'seed-not-shown' | 'markup-ran';

/** One break, named by the page, the width and the element (its test id or classes), never by a position. */
export interface Finding {
  role: string;
  url: string;
  width: number;
  kind: FindingKind;
  /** The element's descriptor (`div[data-testid].class`), when the break belongs to one. */
  element: string | null;
  detail: string;
}

/** React's hydration failures: #418 (text or markup differs), #423 (recovered by a client render), #425 (text). */
export const HYDRATION = /Minified React error #(418|423|425)|react\.dev\/errors\/(418|423|425)|Hydration failed|did not match/;

/** The messages React prints for a hydration failure, minified and not: the unit test runs every allowlist entry over these. */
export const HYDRATION_SAMPLES: readonly string[] = [
  'Uncaught Error: Minified React error #418; visit https://react.dev/errors/418?args[]=text&args[]= for the full message',
  'Minified React error #423; visit https://react.dev/errors/423 for the full message',
  'Error: Minified React error #425; visit https://react.dev/errors/425?args[]= for the full message',
  "Hydration failed because the server rendered HTML didn't match the client.",
  'Warning: Text content did not match. Server: "a" Client: "b"',
];

export interface Allowed { pattern: RegExp; why: string }

/**
 * Console errors the sweep does not count, each with why. EMPTY on purpose: a 403 on a guest's page is a page
 * asking for data its role cannot read, and a 404 is a page asking for something that is not there. Both are
 * defects until somebody shows otherwise, here, in writing.
 */
export const CONSOLE_ALLOWED: readonly Allowed[] = [];

/**
 * ── THE TRACE RECORDER'S OWN BLOCKED SCRIPT, TOLD APART FROM THE PAGE'S ──
 *
 * Playwright's trace recorder puts its snapshot script into every frame. A frame sandboxed without allow-scripts
 * refuses it, and Chrome logs SANDBOX_BLOCK from about:srcdoc although the page ran nothing. Shown on 22 December
 * 2026 with a bare page holding one `<iframe sandbox srcdoc>` and no script in it: nothing logged with tracing off,
 * this line with it on. It is how /admin/mktpl's template previews (plain HTML) went red on every sweep.
 *
 * Not an allowlist entry, because the same words also mean a stored email really carried a script into a preview.
 * So the sweep tests that premise: the line is the page's own when any sandboxed frame on the page holds
 * script-like markup, or when no such frame is left to read; only otherwise is it the recorder's, and counted.
 */
export const SANDBOX_BLOCK = /^Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed and the 'allow-scripts' permission is not set\.?$/;
/* Wider than previewHtml's strip on purpose (a handler after a slash, `<svg/onload=…>`), so the check does not share its gap. */
const SCRIPT_LIKE = /<script\b|[\s/"']on[a-z]+\s*=|javascript:/i;
/** Whether the blocked script can have been the page's: given the srcdoc of every frame sandboxed without scripts. */
export function sandboxBlockIsPagesOwn(srcdocs: readonly string[]): boolean {
  return srcdocs.length === 0 || srcdocs.some((h) => SCRIPT_LIKE.test(h));
}
export const RECORDER_EXCUSE = {
  rule: 'trace-recorder',
  why: "the trace recorder's own script, refused by a sandboxed frame that holds no script (not the page's)",
} as const;

export type ConsoleVerdict =
  | { kind: 'hydration' | 'console'; detail: string }
  | { kind: 'allowed'; why: string };

/** What one console error means. Hydration first, so the allowlist can never reach it. */
export function classifyConsole(text: string, allowed: readonly Allowed[] = CONSOLE_ALLOWED): ConsoleVerdict {
  const detail = text.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (HYDRATION.test(text)) return { kind: 'hydration', detail };
  const hit = allowed.find((a) => a.pattern.test(text));
  return hit === undefined ? { kind: 'console', detail } : { kind: 'allowed', why: hit.why };
}

/** An uncaught error is a hydration failure when React's message says so; otherwise it is a page error. */
export function classifyPageError(message: string): { kind: 'hydration' | 'pageerror'; detail: string } {
  const detail = message.replace(/\s+/g, ' ').trim().slice(0, 300);
  return { kind: HYDRATION.test(message) ? 'hydration' : 'pageerror', detail };
}

/**
 * What `clippedText` may excuse, by rule name. The browser half applies exactly the rules named here and returns
 * how many elements each excused; removing an entry turns its rule off. Nothing else is excused until somebody
 * adds a rule there and a reason here.
 */
export const CLIP_EXCUSES: readonly { rule: string; why: string }[] = [
  { rule: 'ellipsis-with-title', why: 'ends in "…" on purpose and carries the whole text in its title, which a pointer shows' },
  { rule: 'visually-hidden', why: 'text for a screen reader only: a 1px box, clip or clip-path inset(50%) is how it is hidden' },
  { rule: 'aria-hidden', why: 'decoration hidden from assistive technology; a sighted reader loses nothing it needed' },
  { rule: 'carousel', why: 'inside a carousel or a ticker the page marks as one (aria-roledescription="carousel", role="marquee"): it shows one part at a time and the rest is a press of Next, or the ticker, away' },
  { rule: 'native-control', why: 'an input, textarea or select scrolls its own text, and a caret shows where it is' },
  { rule: 'frame-root', why: 'the frame\'s root clips sideways on purpose (studio-app.css); cutOffAtRight names whatever crosses it' },
];

/**
 * What the sweep's cut-off read may excuse (tests/cut-off.ts cutOffAtRightExcusingDecoration), counted the same way.
 */
export const CUT_EXCUSES: readonly { rule: string; why: string }[] = [
  { rule: 'decoration', why: 'inside aria-hidden, or a picture with an empty alt: art that bleeds past the edge on purpose and carries nothing a reader needs' },
  { rule: 'carousel', why: 'a slide of a carousel or a ticker the page marks as one, past the edge until it is shown' },
];

/** The rule names, as `clippedText` takes them. */
export const CLIP_RULES: readonly string[] = CLIP_EXCUSES.map((e) => e.rule);

/**
 * A PLACEHOLDER THAT SAYS THE PAGE IS STILL FETCHING. The app's own words for it are mostly longer than
 * "Loading…": "Reading your cast's sizes…", "Reading the groups…", "Loading the garment…" — about 250 of them, most
 * with no `aria-busy` beside them. A page showing one has not drawn its content yet, so the sweep must not measure
 * it (a one-shot read of a placeholder says nothing about the list it stands in for). Matched against an element's
 * whole text with its white space collapsed; unit/no-break-busy.test.ts runs it over every such string in the app.
 */
export const BUSY_TEXT = /^(?:Loading|Reading)\b.{0,200}(?:…|\.\.\.)$/;

/** True when a text, its white space collapsed, is a still-fetching placeholder (BUSY_TEXT). */
export function isBusyText(text: string): boolean {
  return BUSY_TEXT.test(text.replace(/\s+/g, ' ').trim());
}

/** The descriptor `cutOffAtRight` puts first in each line (`div[testid].a.b +12px at y=40`). */
export function elementOf(line: string): string {
  return line.split(' ')[0] ?? line;
}

/** True when a response status is a server failure. */
export function isServerFailure(status: number): boolean {
  return status >= 500 && status <= 599;
}

/**
 * THE REPORT: by kind, then by element, then the pages — so one component's fix is seen clearing many rows. Kinds
 * and elements are sorted by name, pages by address and width, so two runs of the same breaks print the same text.
 */
export function summarise(findings: readonly Finding[]): string {
  if (findings.length === 0) return 'no breaks';
  const byKind = new Map<FindingKind, Finding[]>();
  for (const f of findings) byKind.set(f.kind, [...(byKind.get(f.kind) ?? []), f]);
  const lines: string[] = [];
  for (const kind of [...byKind.keys()].sort()) {
    const all = byKind.get(kind) ?? [];
    const pages = new Set(all.map((f) => `${f.url}@${f.width}`));
    lines.push(`${kind}: ${all.length} on ${pages.size} page${pages.size === 1 ? '' : 's'}`);
    const byElement = new Map<string, Finding[]>();
    for (const f of all) {
      const key = f.element ?? f.detail.slice(0, 120);
      byElement.set(key, [...(byElement.get(key) ?? []), f]);
    }
    for (const element of [...byElement.keys()].sort()) {
      const where = [...new Set((byElement.get(element) ?? []).map((f) => `${f.role} ${f.url}@${f.width}`))].sort();
      const shown = where.slice(0, 8).join(', ');
      lines.push(`  ${element} — ${shown}${where.length > 8 ? `, and ${where.length - 8} more` : ''}`);
    }
  }
  return lines.join('\n');
}

/** Findings counted by kind, for the run's one-line tally. */
export function tally(findings: readonly Finding[]): Readonly<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const f of findings) out[f.kind] = (out[f.kind] ?? 0) + 1;
  return out;
}
