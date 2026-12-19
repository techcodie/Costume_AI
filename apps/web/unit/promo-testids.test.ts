/**
 * EVERY TEST ID AND ATTRIBUTE A PROMO TOUR TARGETS STILL EXISTS IN THE APP.
 *
 * The recorder cannot be run in a unit test, so this is the check that keeps
 * the tours honest between recordings: rename a targeted test id, or an
 * attribute a target narrows by, and this fails, naming the tour, instead of
 * the next recording failing half-way through a take.
 *
 * What it reads, in apps/web's components, app and lib:
 * - a test id counts only where it is SET, in a `data-testid=` value — as a
 *   string, or among the literals of an expression such as
 *   `data-testid={signup ? 'sign-up' : 'sign-in'}`. Quoted anywhere else it
 *   proves nothing: "empty" is a string in twenty files.
 * - an attribute counts only on an element that sets the target's test id.
 *   data-key=, aria-pressed= and the like are set all over the app.
 *
 * What it cannot see: attribute VALUES (data-state="text" is computed at run
 * time), and a test id handed down through a prop. The rename cases at the
 * end prove the check can fail.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { RECORDER_TEST_IDS, SIGN_IN, PAGE_READY } from '../../../scripts/promo/signin';
import { chain, targetsOf, type Target, type Tour } from '../../../scripts/promo/tour';
import { TOURS } from '../../../scripts/promo/tours/index';

const WEB = join(fileURLToPath(new URL('.', import.meta.url)), '..');

interface Source { readonly file: string; readonly text: string }

function sources(dir: string): Source[] {
  const out: Source[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(p));
    else if (/\.(?:ts|tsx)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) out.push({ file: p, text: readFileSync(p, 'utf8') });
  }
  return out;
}

const SOURCES = ['components', 'app', 'lib'].flatMap((d) => sources(join(WEB, d)));
const APP = SOURCES.map((s) => s.text).join('\n');

/** The value written after an attribute's `=`: a quoted string, or a `{…}` expression with its braces balanced. */
function valueAt(text: string, at: number): string {
  const open = text[at];
  if (open === '"' || open === '\'') return text.slice(at, text.indexOf(open, at + 1) + 1);
  if (open !== '{') return '';
  let depth = 0;
  for (let i = at; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(at, i + 1);
    }
  }
  return '';
}

/** Every plain string literal in a value: `"x"`, `{'x'}`, `{on ? 'a' : 'b'}`, or a template with no `${…}`. */
const literals = (value: string): string[] =>
  [...value.matchAll(/'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\$\n]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? '');

/** The JSX opening tag around a position: back to its `<Name`, forward to its `>`, outside any `{…}`. */
function tagAround(text: string, at: number): string {
  let depth = 0;
  let start = -1;
  for (let i = at; i >= 0 && start < 0; i -= 1) {
    const c = text[i];
    if (c === '}') depth += 1;
    else if (c === '{') depth -= 1;
    else if (depth === 0 && c === '<' && /[A-Za-z]/.test(text[i + 1] ?? '')) start = i;
  }
  if (start < 0) return '';
  depth = 0;
  for (let i = at; i < text.length; i += 1) {
    const c = text[i];
    if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (depth === 0 && c === '>') return text.slice(start, i + 1);
  }
  return '';
}

/**
 * The opening tags that render this test id: every `data-testid=` whose value
 * can be the id — written as a string, or among the literals of an expression
 * such as `{signup ? 'sign-up' : 'sign-in'}` — widened to its whole tag.
 * A test id passed down through a prop is not seen, and fails here loudly.
 */
function settersOf(id: string, files: readonly Source[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const re = /data-testid=/g;
    for (let m = re.exec(f.text); m !== null; m = re.exec(f.text)) {
      if (literals(valueAt(f.text, m.index + m[0].length)).includes(id)) out.push(tagAround(f.text, m.index));
    }
  }
  return out;
}

/** Whether the app renders this test id, as a data-testid. */
function rendersTestId(id: string, files: readonly Source[] = SOURCES): boolean {
  return settersOf(id, files).length > 0;
}

/** Whether an element that renders this test id sets this attribute itself (as `name=`, or a quoted key in props). */
function setsAttribute(id: string, name: string, files: readonly Source[] = SOURCES): boolean {
  return settersOf(id, files).some((tag) => tag.includes(`${name}=`) || tag.includes(`'${name}'`) || tag.includes(`"${name}"`));
}

/** The app's sources with one exact edit made in one file, in memory. Throws if the edit does not apply. */
function renamed(file: string, from: string, to: string): Source[] {
  let applied = 0;
  const out = SOURCES.map((s) => {
    if (!s.file.endsWith(file) || !s.text.includes(from)) return s;
    applied += 1;
    return { ...s, text: s.text.replace(from, to) };
  });
  if (applied !== 1) throw new Error(`the edit "${from}" applied to ${applied} files named ${file}, not one: this check would test nothing`);
  return out;
}

/** Every target in a tour: steps in all three phases, the requirements, and every container. */
function targets(t: Tour): Target[] {
  const fromSteps = [...t.setup, ...t.steps, ...t.cleanup].flatMap((s) => targetsOf(s));
  const fromRequires = t.requires.flatMap((r) => (r.kind === 'answer' ? [] : [...chain(r.target), ...(r.kind === 'absent' ? r.once.flatMap(chain) : [])]));
  return [...fromSteps, ...fromRequires];
}

const used: { owner: string; id: string }[] = [
  ...TOURS.flatMap((t) => targets(t).flatMap((x) => (x.by === 'element' && x.testId !== undefined ? [{ owner: t.id, id: x.testId }] : []))),
  ...RECORDER_TEST_IDS.map((id) => ({ owner: 'the recorder\'s sign-in', id })),
];

/** Every attribute a target narrows by, with the test id of the element that must carry it. */
const attributesOf = (owner: string, xs: readonly Target[]): { owner: string; id: string; name: string }[] => xs.flatMap((x) => {
  if (x.by !== 'element' || x.testId === undefined) return [];
  const id = x.testId;
  return [...Object.keys(x.attr ?? {}), ...Object.keys(x.attrPrefix ?? {})].map((name) => ({ owner, id, name }));
});

const attributes: { owner: string; id: string; name: string }[] = [
  ...TOURS.flatMap((t) => attributesOf(t.id, targets(t))),
  ...attributesOf('the recorder\'s sign-in', [SIGN_IN.rolesReady, SIGN_IN.role('designer')]),
];

describe('promo tours target what the app renders', () => {
  it('reads the app and finds targets to check', () => {
    // NON-VACUITY: an empty read, or a tour list that lost its targets, would pass everything below.
    expect(APP.length).toBeGreaterThan(100_000);
    expect(used.length).toBeGreaterThan(20);
    expect(used.map((u) => u.id)).toContain('scene-card');
    expect(attributes.length).toBeGreaterThan(5);
  });

  it.each(used.map((u) => [u.owner, u.id] as const))('%s: test id "%s" exists in apps/web', (owner, id) => {
    expect(rendersTestId(id), `${owner} targets data-testid "${id}", which nothing in apps/web renders`).toBe(true);
  });

  it.each([...new Map(attributes.map((a) => [`${a.owner}:${a.id}:${a.name}`, a])).values()].map((a) => [a.owner, a.id, a.name] as const))(
    '%s: the element with test id "%s" sets %s',
    (owner, id, name) => {
      expect(setsAttribute(id, name), `${owner} targets ${name} on data-testid "${id}", which that element does not set`).toBe(true);
    },
  );

  /*
   * THE CHECK ITSELF MUST BE ABLE TO FAIL. Each case makes one real rename in
   * the app's source, in memory, and the predicate must flip. These are the
   * renames a looser check (the id quoted anywhere, the attribute set anywhere)
   * stayed green through: "empty" is a quoted string in about twenty files, and
   * data-key=, data-selected= and aria-pressed= are set all over the app.
   */
  it.each([
    ['components/SceneStudio.tsx', 'data-testid="empty"', 'data-testid="empty-studio"', 'empty', null],
    ['components/CastFilter.tsx', 'data-key={c.key}', 'data-name={c.key}', 'cast-filter-chip', 'data-key'],
    ['components/CastFilter.tsx', 'data-selected={selected?.key ?? \'\'}', 'data-chosen={selected?.key ?? \'\'}', 'cast-filter', 'data-selected'],
    ['components/ResearchPanel.tsx', 'aria-pressed={opts.books}', 'aria-checked={opts.books}', 'research-books-toggle', 'aria-pressed'],
  ] as const)('notices %s losing %s', (file, from, to, id, attribute) => {
    const after = renamed(file, from, to);
    if (attribute === null) {
      expect(rendersTestId(id)).toBe(true);
      expect(rendersTestId(id, after)).toBe(false);
    } else {
      expect(setsAttribute(id, attribute)).toBe(true);
      expect(setsAttribute(id, attribute, after)).toBe(false);
    }
  });

  it('signs in with the targets the sign-in spec uses', () => {
    const ids = [SIGN_IN.rolesReady, SIGN_IN.role('designer'), SIGN_IN.form, SIGN_IN.email, SIGN_IN.password, SIGN_IN.submit, PAGE_READY.loading]
      .flatMap((t) => (t.testId === undefined ? [] : [t.testId]));
    for (const id of ids) expect(RECORDER_TEST_IDS, `${id} is used by the recorder but not checked`).toContain(id);
    expect(APP).toContain('data-page-hydrated=');
  });
});
