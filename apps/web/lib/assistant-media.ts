/**
 * WHAT AN ANSWER BRINGS BESIDE ITS WORDS (the contract's last section; sir's 19 December call): the words Talk says
 * when the question was asked by voice, and the pictures of the notes the answer quotes. Read from the reply through
 * guards, as every shape from the API is (lib/assistant-chat.ts), and arranged for the corner: each note's pictures
 * under the source that quotes it.
 *
 * No React here. unit/assistant-media.test.ts holds these.
 */
import type { AssistantPicture } from './assistant-contract';

/** A picture's permanent address (0174): the page keeps this, and each showing asks for a fresh storage link. */
export function pictureUrl(sha256: string): string {
  return `/api/cms-image/${sha256}`;
}

/** What a picture is called, on its button and in the lightbox: its caption, else the note it is from. */
export function pictureName(p: { caption: string | null }, title: string): string {
  const c = p.caption?.trim() ?? '';
  return c !== '' ? c : `Picture from ${title}`;
}

/** The [n] an answer marks a source with, wherever it is written: its citations, its source lines, its pictures, the saved copy. */
export const sourceMark = (n: number): string => `[${n}]`;

/** What a thumbnail shows when its picture would not load. */
export const pictureGone = (name: string): string => `${name}: the picture could not be loaded`;

/**
 * A thumbnail's name, for the ear and on the tooltip: what it shows (the picture's name, or that it would not load)
 * and the [n] of its source, as the badge on it shows. One string, so the two can never say different things.
 */
export const pictureLabel = (shows: string, n: number): string => `${shows} ${sourceMark(n)}`;

/** A picture's identity in a list: its note and its bytes. Never its place, which an admin can change. */
export const pictureKey = (p: { itemId: string; sha256: string }): string => `${p.itemId}:${p.sha256}`;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function isAssistantPicture(x: unknown): x is AssistantPicture {
  return isRecord(x) && typeof x['itemId'] === 'string' && typeof x['sha256'] === 'string' && /^[0-9a-f]{64}$/.test(x['sha256'])
    && typeof x['position'] === 'number' && Number.isInteger(x['position']) && x['position'] >= 0
    && (x['caption'] === null || typeof x['caption'] === 'string');
}

/** One source's pictures, by the source's number. */
export interface SourcePictures { n: number; itemId: string; title: string; pictures: AssistantPicture[] }

export interface ShownMedia {
  /** What Talk says for this reply; null when it was not asked by voice. */
  spoken: string | null;
  /** The quoted notes' pictures, each note's under the first source that quotes it, in the note's order. */
  bySource: SourcePictures[];
  /** Pictures the API sent in a shape this page cannot read: said under the answer, never dropped in silence. */
  unreadable: number;
  /** The API could not read the quoted notes' pictures this time (the contract's `picturesMissing`), or sent them in
   *  something that is not a list: said too, without a number. */
  missing: boolean;
}

export const NO_MEDIA: ShownMedia = { spoken: null, bySource: [], unreadable: 0, missing: false };

/**
 * The media of one reply. `sources` are the reply's own; a picture whose note no source names is counted as
 * unreadable rather than shown somewhere it does not belong.
 */
export function mediaOf(reply: unknown, sources: readonly { n: number; title: string; itemId: string | null }[]): ShownMedia {
  if (!isRecord(reply)) return NO_MEDIA;
  const s = reply['spoken'];
  const spoken = isRecord(s) && typeof s['text'] === 'string' ? s['text'] : null;
  const raw = reply['pictures'];
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  // Pictures that are not a list at all were never counted by anybody: they are missing, said without a number.
  const notAList = raw !== undefined && !Array.isArray(raw);
  let unreadable = 0;
  const bySource: SourcePictures[] = [];
  for (const x of list) {
    if (!isAssistantPicture(x)) {
      unreadable += 1;
      continue;
    }
    let group = bySource.find((g) => g.itemId === x.itemId);
    if (group === undefined) {
      const first = [...sources].sort((a, b) => a.n - b.n).find((src) => src.itemId === x.itemId);
      if (first === undefined) {
        unreadable += 1;
        continue;
      }
      group = { n: first.n, itemId: x.itemId, title: first.title, pictures: [] };
      bySource.push(group);
    }
    // (item, sha) is the table's key, so a repeat is not a second picture: drawn once, and not counted as one that
    // could not be shown, because the picture it names was.
    if (!group.pictures.some((p) => p.sha256 === x.sha256)) group.pictures.push(x);
  }
  for (const g of bySource) g.pictures.sort((a, b) => a.position - b.position);
  bySource.sort((a, b) => a.n - b.n);
  return { spoken, bySource, unreadable, missing: reply['picturesMissing'] === true || notAList };
}

/** The line under an answer when some of its pictures could not be read; null when all could. */
export function unreadableLine(n: number): string | null {
  return n <= 0 ? null : `${n} picture${n === 1 ? '' : 's'} for this answer could not be shown.`;
}

export const PICTURES_MISSING = 'The pictures for this answer could not be loaded. Ask again to see them.';

/** The line under an answer about its pictures: missing altogether, or some unreadable; null when all were shown. */
export function mediaLine(m: Pick<ShownMedia, 'unreadable' | 'missing'>): string | null {
  return m.missing ? PICTURES_MISSING : unreadableLine(m.unreadable);
}
