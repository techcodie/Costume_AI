/**
 * MOVING WHAT THIS BROWSER KEPT TO THE TEAM — Update 5, Prompt 2d.
 *
 * Update 4 kept 26 collections in IndexedDB (`lib/preview-store.ts`). When a
 * collection gets its tables, its screen offers to move what this browser
 * still holds: files are uploaded first (`lib/files.ts`) and their kept ids
 * replaced by `org_files` ids, then the items go to `POST
 * /v1/imports/<collection>`. On success the collection is marked
 * `imported:<iso>` — and the kept data is LEFT IN PLACE: nothing is deleted
 * until the server has confirmed it, and the server's `client_id` makes a
 * second move harmless.
 *
 * Removed 90 days after Prompt 16 ships (D37); `tests/import-bridge-expiry`
 * (Prompt 19) is the reminder.
 *
 * Since Prompt 19.1 this is the ONLY way into the browser store: the screens
 * that offer a move name their kept collection by its key, the control room
 * counts what is left, and the look review desk reads how many reviews stayed
 * behind. Deleting the bridge and the store together removes every one.
 */
import { readDoc, readFile, writeDoc } from './preview-store';
import { uploadFile, type FileKind } from './files';

export { keptCounts, orgKey, projectKey, readDoc as readKept } from './preview-store';

export interface ImportOutcome { imported: number; alreadyThere: number; refused: { clientId: string; reason: string }[] }

/** Where the "already moved" mark for a kept collection lives. */
export const importMarkKey = (storeKey: string): string => `import-mark:${storeKey}`;

export interface BridgeSpec<Doc> {
  /** The preview-store key, e.g. `project:<id>:locations`. */
  storeKey: string;
  /** The server collection, e.g. `locations`. */
  collection: string;
  projectId?: string | null;
  /** The kept document's items, each with its own `id`. */
  itemsOf: (doc: Doc) => Record<string, unknown>[];
  /** Fields of an item that hold a kept file id, and what kind of file each is. */
  fileFields?: { field: string; kind: FileKind }[];
  /** Where this part's "already moved" mark lives, when one kept document is moved as several parts. */
  markKey?: string;
  /** The part moved after this one (a folder before the articles that name it). */
  next?: BridgeSpec<Doc>;
}

/** How many kept items still wait to be moved: null when the browser could not be read. */
export async function pendingCount<Doc>(spec: BridgeSpec<Doc>): Promise<number | null> {
  const later = spec.next === undefined ? 0 : await pendingCount(spec.next);
  if (later === null) return null;
  const mark = await readDoc<string>(importMarkKey(spec.markKey ?? spec.storeKey));
  if (!mark.ok) return null;
  if (mark.value !== undefined) return later;
  const kept = await readDoc<Doc>(spec.storeKey);
  if (!kept.ok) return null;
  return (kept.value === undefined ? 0 : spec.itemsOf(kept.value).length) + later;
}

export async function moveCollection<Doc>(
  spec: BridgeSpec<Doc>,
  onProgress: (done: number, total: number) => void = () => {},
): Promise<{ ok: true; outcome: ImportOutcome } | { ok: false; error: string }> {
  const first = await movePart(spec, onProgress);
  if (!first.ok || spec.next === undefined) return first;
  const rest = await moveCollection(spec.next, onProgress);
  if (!rest.ok) return rest;
  return { ok: true, outcome: {
    imported: first.outcome.imported + rest.outcome.imported,
    alreadyThere: first.outcome.alreadyThere + rest.outcome.alreadyThere,
    refused: [...first.outcome.refused, ...rest.outcome.refused],
  } };
}

async function movePart<Doc>(
  spec: BridgeSpec<Doc>,
  onProgress: (done: number, total: number) => void,
): Promise<{ ok: true; outcome: ImportOutcome } | { ok: false; error: string }> {
  const already = await readDoc<string>(importMarkKey(spec.markKey ?? spec.storeKey));
  if (already.ok && already.value !== undefined) return { ok: true, outcome: { imported: 0, alreadyThere: 0, refused: [] } };
  const kept = await readDoc<Doc>(spec.storeKey);
  if (!kept.ok) return { ok: false, error: 'This browser would not let its saved items be read.' };
  if (kept.value === undefined) return { ok: true, outcome: { imported: 0, alreadyThere: 0, refused: [] } };
  const items = spec.itemsOf(kept.value);
  const refused: ImportOutcome['refused'] = [];
  const ready: Record<string, unknown>[] = [];
  let done = 0;
  for (const item of items) {
    const prepared = { ...item };
    let failed: string | null = null;
    for (const { field, kind } of spec.fileFields ?? []) {
      const keptId = item[field];
      if (typeof keptId !== 'string' || keptId === '') continue;
      const blob = await readFile(keptId);
      if (blob === null) { failed = `its ${field} is no longer in this browser`; break; }
      const name = `${field}.${(blob.type.split('/')[1] ?? 'bin').replace(/[^a-z0-9]/g, '')}`;
      const up = await uploadFile(new File([blob], name, { type: blob.type }), { kind, projectId: spec.projectId ?? null });
      if (!up.ok) { failed = up.error; break; }
      prepared[field] = up.file.id;
    }
    if (failed === null) ready.push(prepared); else refused.push({ clientId: String(item['id'] ?? ''), reason: failed });
    done += 1;
    onProgress(done, items.length);
  }
  const query = spec.projectId == null ? '' : `?projectId=${encodeURIComponent(spec.projectId)}`;
  try {
    const r = await fetch(`/api/imports/${encodeURIComponent(spec.collection)}${query}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: ready }),
    });
    const body = await r.json().catch(() => ({})) as Partial<ImportOutcome> & { error?: string };
    if (!r.ok) return { ok: false, error: body.error ?? 'The items could not be moved.' };
    const outcome: ImportOutcome = {
      imported: body.imported ?? 0, alreadyThere: body.alreadyThere ?? 0, refused: [...refused, ...(body.refused ?? [])],
    };
    // Marked only once the server answered; the kept items stay where they are.
    await writeDoc(importMarkKey(spec.markKey ?? spec.storeKey), `imported:${new Date().toISOString()}`);
    return { ok: true, outcome };
  } catch {
    return { ok: false, error: 'The studio could not be reached — nothing was moved; try again.' };
  }
}
