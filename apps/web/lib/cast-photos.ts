/**
 * CAST PHOTOS IN ONE GO: which file is whose.
 *
 * A folder of headshots is named the way people name them — one file per
 * character, `ALEXEI.png`, `MARIA.png` — so the file's name IS the claim about
 * who it shows. This decides, for each file, the one character that claim
 * names in one production, or says why it names none.
 *
 * THE MATCH IS EXACT. A name is compared after the differences that carry no
 * meaning are removed — case, an extension, a folder, `%20` or `_` for a
 * space, runs of spaces — and nothing else. No near-misses, no "did you mean":
 * a photo put on the wrong person looks exactly like one put on the right
 * person, so a file that does not name exactly one character is shown, with
 * the reason, and used for nobody.
 *
 *   - by the character's name first;
 *   - failing that, by the name of the actor linked to the character, so a
 *     casting folder named by actor works too — unless that actor plays two
 *     of the production's characters, which names neither;
 *   - two files naming the same character: neither is used, because picking
 *     one would be choosing by the order the files arrived in.
 */

export const CAST_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const CAST_MAX_BYTES = 25 * 1024 * 1024;

/** The picture type from the first bytes — a file's extension or the browser's guess is not evidence. */
export function sniffImageType(head: Uint8Array): (typeof CAST_IMAGE_TYPES)[number] | null {
  const at = (i: number): number => head[i] ?? -1;
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'image/png';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) return 'image/gif';
  if (at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return 'image/webp';
  return null;
}

/** A name with the meaningless differences removed. Used on both sides, so they compare like for like. */
export function normaliseName(raw: string): string {
  let s = raw;
  try { s = decodeURIComponent(s); } catch { /* a stray % is part of the name, not an escape */ }
  return s.normalize('NFC').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
}

/** What a file's name says: its last path segment, without the extension. */
export function nameFromPath(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  const dot = base.lastIndexOf('.');
  return normaliseName(dot > 0 ? base.slice(0, dot) : base);
}

export interface CastFile {
  /** Minted when the file is read, and never changed: the row's identity. */
  id: string;
  /** Where it came from: the file's name, or its path inside a folder or a zip. */
  path: string;
  size: number;
  /** From the first bytes; null when it is not a picture this page can store. */
  type: string | null;
}
export interface CastCharacter { id: string; name: string; normalized: string; actors: string[]; hasPhoto: boolean }

export type CastRow =
  | { file: CastFile; state: 'match'; characterId: string; by: 'name' | 'actor'; replaces: boolean }
  | { file: CastFile; state: 'unmatched'; read: string }
  | { file: CastFile; state: 'ambiguous'; read: string; characterIds: string[] }
  | { file: CastFile; state: 'duplicate'; characterId: string }
  | { file: CastFile; state: 'not-image' }
  | { file: CastFile; state: 'too-large' };

export function matchCastPhotos(files: readonly CastFile[], characters: readonly CastCharacter[], maxBytes: number = CAST_MAX_BYTES): CastRow[] {
  const byName = new Map<string, Set<string>>();
  const byActor = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, id: string): void => {
    if (k === '') return;
    const s = m.get(k) ?? new Set<string>();
    s.add(id);
    m.set(k, s);
  };
  for (const c of characters) {
    add(byName, normaliseName(c.name), c.id);
    add(byName, normaliseName(c.normalized), c.id);
    for (const a of c.actors) add(byActor, normaliseName(a), c.id);
  }
  const hasPhoto = new Map(characters.map((c) => [c.id, c.hasPhoto]));

  const first: CastRow[] = files.map((file): CastRow => {
    if (file.type === null) return { file, state: 'not-image' };
    if (file.size > maxBytes) return { file, state: 'too-large' };
    const read = nameFromPath(file.path);
    const named = [...(byName.get(read) ?? [])];
    if (named.length > 1) return { file, state: 'ambiguous', read, characterIds: named };
    if (named.length === 1) {
      const id = named[0] as string;
      return { file, state: 'match', characterId: id, by: 'name', replaces: hasPhoto.get(id) === true };
    }
    const played = [...(byActor.get(read) ?? [])];
    if (played.length > 1) return { file, state: 'ambiguous', read, characterIds: played };
    if (played.length === 1) {
      const id = played[0] as string;
      return { file, state: 'match', characterId: id, by: 'actor', replaces: hasPhoto.get(id) === true };
    }
    return { file, state: 'unmatched', read };
  });

  const claims = new Map<string, number>();
  for (const r of first) if (r.state === 'match') claims.set(r.characterId, (claims.get(r.characterId) ?? 0) + 1);
  return first.map((r): CastRow => (r.state === 'match' && (claims.get(r.characterId) ?? 0) > 1 ? { file: r.file, state: 'duplicate', characterId: r.characterId } : r));
}

/**
 * The production a zip or folder names, when its name is exactly one
 * production's title — "The%20Long%20Winter.zip" names The Long Winter. Null
 * when it names none, or more than one.
 */
export function productionNamed(sourceName: string, productions: readonly (readonly [string, string])[]): string | null {
  /* Only `.zip` comes off (a folder's name has no extension to lose), then the " (1)" a second download adds. */
  const base = sourceName.split(/[\\/]/).filter((s) => s !== '').pop() ?? sourceName;
  const read = normaliseName(base.replace(/\.zip$/i, '').replace(/\s*\(\d+\)$/, ''));
  const hits = productions.filter(([, title]) => normaliseName(title) === read);
  return hits.length === 1 ? (hits[0]?.[0] ?? null) : null;
}
