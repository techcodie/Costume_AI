/**
 * THE PREVIEW STORE — where a screen built before its tables kept its data:
 * in this browser, never on the server, seen by nobody else.
 *
 * Update 4's first rule ("frontend first", docs/prototype-parity-build-log.md):
 * a screen that kept anything here said so in one line, and its menu item
 * carried a Preview tag. Every screen reads the server now, and the line, the
 * tag and the screens' hook were retired (Update 5, Prompt 19.1).
 *
 * ── WHO MAY IMPORT THIS ──
 *
 * Only `import-bridge.ts`, which moves what a browser still holds to the
 * team, and the bridge's own test helpers. Everything else goes through the
 * bridge, so deleting the two together (D37; `tests/import-bridge-expiry`
 * says when) leaves nothing pointing here.
 *
 * ── WHY IndexedDB, NOT localStorage ──
 *
 * Pictures and audio are part of what these screens keep — a banner, a brand's
 * reference image, a song's MP3 — and localStorage holds a few megabytes of
 * text in all. IndexedDB stores a Blob as it is and holds far more.
 *
 * ── A FAILED READ IS NOT AN EMPTY ONE ──
 *
 * IndexedDB can be refused: a private window, storage turned off, a quota
 * reached. Every read here says whether it could read at all, so a screen
 * shows "this browser cannot keep it" instead of an empty list that looks like
 * nothing was ever added.
 *
 * ── IDENTITY ──
 *
 * Every row a screen keeps here carries an `id` minted once, when the row is
 * made (`newId`), and every reference between rows is by that id: a team
 * member's manager is the manager's id, never their name, so renaming one
 * person cannot re-point anyone else. No React here.
 */
import { newId } from './new-id';

const DB_NAME = 'costume-preview';
const DB_VERSION = 1;
const DOCS = 'docs';
const FILES = 'files';

/** A read that could not happen is `{ ok: false }`; a key never written is `{ ok: true, value: undefined }`. */
export type PreviewRead<T> = { ok: true; value: T | undefined } | { ok: false };

let opening: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (opening !== null) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DOCS)) db.createObjectStore(DOCS);
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB refused to open'));
    request.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
  });
  /* A refusal is not cached: the next call tries again, so a window that gets
     storage back (a quota freed) recovers without a reload. */
  opening.catch(() => { opening = null; });
  return opening;
}

function run<R>(store: string, mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
  return openDb().then((db) => new Promise<R>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = act(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  }));
}

/** The key a project's collection is kept under: `project:<projectId>:<collection>`. */
export function projectKey(projectId: string, collection: string): string {
  return `project:${projectId}:${collection}`;
}

/** The key an organisation-wide collection is kept under: `org:<orgId>:<collection>`. */
export function orgKey(orgId: string, collection: string): string {
  return `org:${orgId}:${collection}`;
}

export async function readDoc<T>(key: string): Promise<PreviewRead<T>> {
  try {
    const value = await run<T | undefined>(DOCS, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

/**
 * Resolves false when the browser refused the write; the caller says so.
 * `writer` names the reader that made it, which then ignores its own
 * announcement (see `announce`).
 */
export async function writeDoc<T>(key: string, value: T, writer = ''): Promise<boolean> {
  try {
    await run(DOCS, 'readwrite', (s) => s.put(value, key));
    announce(key, writer);
    return true;
  } catch {
    return false;
  }
}

export async function deleteDoc(key: string): Promise<boolean> {
  try {
    await run(DOCS, 'readwrite', (s) => s.delete(key));
    announce(key, '');
    return true;
  } catch {
    return false;
  }
}

/** Keeps a file (an image, an audio clip) and returns its id, or null when refused. */
export async function putFile(file: Blob): Promise<string | null> {
  const id = newId();
  try {
    await run(FILES, 'readwrite', (s) => s.put(file, id));
    return id;
  } catch {
    return null;
  }
}

export async function readFile(id: string): Promise<Blob | null> {
  try {
    const blob = await run<Blob | undefined>(FILES, 'readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>);
    return blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteFile(id: string): Promise<boolean> {
  try {
    await run(FILES, 'readwrite', (s) => s.delete(id));
    return true;
  } catch {
    return false;
  }
}

/* ── other readers ──
 * A write is announced on a BroadcastChannel so another tab — or another
 * screen in this one — showing the same collection reads it again rather than
 * keeping a copy that is now old.
 *
 * A channel hears every other channel of its name, IN THIS TAB TOO, so the
 * reader that made a write hears it as well. Re-reading what it already shows
 * is not harmless: while someone types, each key is a write, and a re-read
 * that lands between two of them puts the older text back under the caret. So
 * a write names its writer, and that reader ignores it. */
const CHANNEL = 'costume-preview';

function announce(key: string, writer: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage({ key, writer });
    ch.close();
  } catch {
    /* No channel: other tabs see the change on their next load. */
  }
}

/**
 * Calls `onChange` when `key` is written by anyone but `self` — another tab,
 * or another reader in this one. Returns the unsubscribe.
 */
export function watchDoc(key: string, onChange: () => void, self = ''): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e: MessageEvent<{ key?: string; writer?: string }>) => {
    if (e.data?.key !== key) return;
    if (self !== '' && e.data.writer === self) return;
    onChange();
  };
  return () => ch.close();
}

/**
 * How much this browser still keeps (Update 5, Prompt 16a: the control room's
 * Data tab shows the import bridge's state). Null when the store cannot be
 * read — unread is not "nothing kept".
 */
export async function keptCounts(): Promise<{ docs: number; files: number } | null> {
  try {
    const docs = await run(DOCS, 'readonly', (s) => s.count());
    const files = await run(FILES, 'readonly', (s) => s.count());
    return { docs, files };
  } catch {
    return null;
  }
}
