/**
 * WRITE YOUR OWN SCENES (the teacher's Content Studio menu, 30 November 2026;
 * 0154): the shapes the page reads from /v1/projects/<id>/written-scenes, and
 * the words for each kind of line. No React here, so a spec can import them.
 *
 * THE PARSER IS THE PRODUCT: the page never compiles the Fountain file or
 * counts scenes itself. The heading line, the file and its problems all come
 * from the API, which is the code a send runs; a scene count shown after a
 * send is the parsed draft's own.
 */

export const ELEMENT_KINDS = ['action', 'character', 'parenthetical', 'dialogue', 'transition'] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];

/** Each kind as the page names it, and what goes in it. */
export const KIND_LABEL: Readonly<Record<ElementKind, { label: string; hint: string }>> = {
  action: { label: 'Action', hint: 'What we see and hear' },
  character: { label: 'Character', hint: 'The name of who speaks' },
  parenthetical: { label: 'Parenthetical', hint: 'How it is said (quietly)' },
  dialogue: { label: 'Dialogue', hint: 'What they say' },
  transition: { label: 'Transition', hint: 'CUT TO:' },
};

export const EXTENSIONS = ['V.O.', 'O.S.', 'O.C.', "CONT'D"] as const;
export const INT_EXT = ['INT', 'EXT', 'INT/EXT'] as const;
export type IntExt = (typeof INT_EXT)[number];

export interface WrittenElement { id: string; kind: ElementKind; text: string; extension: string | null }

export interface WrittenScene {
  id: string;
  intExt: IntExt | null;
  location: string | null;
  timeOfDay: string | null;
  /** The heading line as the API writes it into the file, or null while the scene has none. */
  heading: string | null;
  elements: WrittenElement[];
  updatedAt?: string;
  /** The notebook sheet (0259): the API gives a line-by-line scene its text as a sheet too. */
  title: string | null;
  body: string;
  notes: string | null;
}

export interface WrittenSend {
  id: string;
  scriptId: string | null;
  filename: string;
  scenesSent: number;
  at: string;
  by: string | null;
  /** The parsed draft: its file name and the parser's scene count. Null once the draft was deleted. */
  draft: { filename: string | null; scenes: number | null } | null;
}

export interface WrittenProblem { sceneId: string; elementId: string | null; message: string }

export interface WrittenScenesRead {
  production: { id: string; title: string; archived: boolean };
  scenes: WrittenScene[];
  sends: WrittenSend[];
}

export interface FountainPreview { text: string; filename: string; scenes: number; problems: WrittenProblem[] }

/** The first words of a scene, for its card: its first action or dialogue line, or that it has none yet. */
export function firstWords(s: Pick<WrittenScene, 'elements'>): string {
  const line = s.elements.find((e) => e.kind === 'action' || e.kind === 'dialogue');
  if (line === undefined) return s.elements.length === 0 ? 'Nothing written yet.' : '—';
  const t = line.text.replace(/\s+/g, ' ').trim();
  return t.length > 140 ? `${t.slice(0, 139)}…` : t;
}

/** A new, empty line of a kind, with an id that will not change while it is typed into. */
export function newElement(kind: ElementKind): WrittenElement {
  return { id: crypto.randomUUID(), kind, text: '', extension: null };
}
